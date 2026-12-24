from datetime import UTC, datetime
from uuid import UUID

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.settings import ACCOUNT_SECURITY_KEY, Settings
from tests.support import PASSWORD, email_token

pytestmark = pytest.mark.integration
NEW_PASSWORD = "NewStudyflowPassword456!"


async def test_legacy_account_access_and_pending_registration_recovery(client, db):
    from app.core.security import hash_password
    from app.models.user import User

    async with AsyncSession(db) as session, session.begin():
        session.add(
            User(
                name="Existing",
                email="legacy@example.com",
                password_hash=await hash_password(PASSWORD),
            )
        )
    login = await client.post(
        "/api/v1/sessions", json={"email": "legacy@example.com", "password": PASSWORD}
    )
    assert login.status_code == 201 and not login.json()["data"]["emailVerified"]
    await client.post("/api/v1/users/password-reset/request", json={"email": "legacy@example.com"})
    with pytest.raises(AssertionError, match="Expected account email"):
        email_token("legacy@example.com", "Reset your Studyflow password")
    await client.post(
        "/api/v1/users/email-verification/request", json={"email": "legacy@example.com"}
    )
    token = email_token("legacy@example.com")
    assert (
        await client.post(
            "/api/v1/users/email-verification/confirm", json={"token": token, "password": PASSWORD}
        )
    ).status_code == 200
    assert (await client.get("/api/v1/users/me")).json()["data"]["emailVerified"]

    pending = "pending@example.com"
    assert (
        await client.post(
            "/api/v1/users", json={"name": "Pending", "email": pending, "password": PASSWORD}
        )
    ).status_code == 201
    old_verification = email_token(pending)
    await client.post("/api/v1/users/password-reset/request", json={"email": pending})
    reset = email_token(pending, "Reset your Studyflow password")
    assert (
        await client.post(
            "/api/v1/users/password-reset/confirm", json={"token": reset, "password": NEW_PASSWORD}
        )
    ).status_code == 200
    assert (
        await client.post(
            "/api/v1/users/email-verification/confirm",
            json={"token": old_verification, "password": PASSWORD},
        )
    ).status_code == 400
    assert (
        await client.post("/api/v1/sessions", json={"email": pending, "password": PASSWORD})
    ).status_code == 401
    login = await client.post("/api/v1/sessions", json={"email": pending, "password": NEW_PASSWORD})
    assert login.status_code == 201 and login.json()["data"]["emailVerified"]


async def test_verification_required_single_use_and_private(client, db):
    email = "new@example.com"
    signup = await client.post(
        "/api/v1/users", json={"name": "New Student", "email": email, "password": PASSWORD}
    )
    assert signup.status_code == 201 and not signup.json()["data"]["emailVerified"]
    token = email_token(email)
    assert token not in signup.text
    credentials = {"email": email, "password": PASSWORD}
    assert (await client.post("/api/v1/sessions", json=credentials)).status_code == 403
    async with AsyncSession(db) as session:
        record = await session.get(Settings, UUID(signup.json()["data"]["id"]))
        assert token not in str(record.preferences)
        assert record.preferences[ACCOUNT_SECURITY_KEY]["verification"]["digest"]
    path = "/api/v1/users/email-verification/confirm"
    assert (
        await client.post(path, json={"token": token, "password": "WrongPassword123!"})
    ).status_code == 400
    assert (await client.post(path, json={"token": token, "password": PASSWORD})).status_code == 200
    assert (await client.post(path, json={"token": token, "password": PASSWORD})).status_code == 400
    login = await client.post("/api/v1/sessions", json=credentials)
    assert login.status_code == 201 and login.json()["data"]["emailVerified"]
    assert ACCOUNT_SECURITY_KEY not in (await client.get("/api/v1/preferences")).text
    assert ACCOUNT_SECURITY_KEY not in (await client.get("/api/v1/data-exports")).text


async def test_reset_expires_consumes_and_revokes_all_sessions(actor, db):
    email = actor.user["email"]
    request_path = "/api/v1/users/password-reset/request"
    confirm_path = "/api/v1/users/password-reset/confirm"
    actual = await actor.client.post(request_path, json={"email": email})
    missing = await actor.client.post(request_path, json={"email": "missing@example.com"})
    assert actual.json() == missing.json()
    original = email_token(email, "Reset your Studyflow password")
    await actor.client.post(request_path, json={"email": email})
    assert original == email_token(email, "Reset your Studyflow password")
    async with AsyncSession(db) as session, session.begin():
        record = await session.get(Settings, UUID(actor.user["id"]))
        state = record.preferences[ACCOUNT_SECURITY_KEY]
        state["reset"]["expires_at"] = int(datetime.now(UTC).timestamp()) - 1
        state["reset"]["resend_after"] = 0
        record.preferences = {**record.preferences, ACCOUNT_SECURITY_KEY: dict(state)}
        from sqlalchemy.orm.attributes import flag_modified

        flag_modified(record, "preferences")
    assert (
        await actor.client.post(confirm_path, json={"token": original, "password": NEW_PASSWORD})
    ).status_code == 400
    await actor.client.post(request_path, json={"email": email})
    token = email_token(email, "Reset your Studyflow password")
    assert token != original
    from app.main import app

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://localhost:8000"
    ) as second:
        assert (
            await second.post("/api/v1/sessions", json={"email": email, "password": PASSWORD})
        ).status_code == 201
        assert (
            await actor.client.post(confirm_path, json={"token": token, "password": NEW_PASSWORD})
        ).status_code == 200
        assert (await second.get("/api/v1/users/me")).status_code == 401
    assert (await actor.client.get("/api/v1/users/me")).status_code == 401
    assert (
        await actor.client.post(confirm_path, json={"token": token, "password": NEW_PASSWORD})
    ).status_code == 400
    assert (
        await actor.client.post("/api/v1/sessions", json={"email": email, "password": PASSWORD})
    ).status_code == 401
    assert (
        await actor.client.post("/api/v1/sessions", json={"email": email, "password": NEW_PASSWORD})
    ).status_code == 201
