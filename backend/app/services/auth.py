import logging
from datetime import UTC, datetime, timedelta
from hmac import compare_digest
from typing import Literal
from uuid import UUID

from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.core.email_delivery import AccountEmail
from app.core.exceptions import ApiError
from app.core.security import (
    create_session_token,
    digest_session_token,
    hash_password,
    verify_password,
)
from app.models.user import User
from app.repositories.auth import AuthRepository
from app.schemas.auth import (
    AccountSecurity,
    EmailChallenge,
    EmailRequest,
    LoginRequest,
    PasswordResetRequest,
    ProfilePatch,
    SessionUser,
    SignupRequest,
    VerificationRequest,
)

logger = logging.getLogger("studyflow.services.auth")
EmailPurpose = Literal["verification", "reset"]


class AuthService:
    def __init__(self, repository: AuthRepository, settings: Settings) -> None:
        self.repository = repository
        self.settings = settings

    async def signup(self, payload: SignupRequest) -> tuple[SessionUser, AccountEmail]:
        logger.info("account_signup_started")
        email = str(payload.email).lower()
        if await self.repository.find_by_email(email) is not None:
            raise ApiError(409, "An account with this email already exists.")
        password_hash = await hash_password(payload.password)
        try:
            async with self.repository.session.begin_nested():
                user = await self.repository.create_user(payload.name, email, password_hash)
        except IntegrityError as exc:
            # The unique DB constraint also handles concurrent signups for one email.
            raise ApiError(409, "An account with this email already exists.") from exc
        state = AccountSecurity(verification_required=True)
        mail = await self.issue_challenge(user, state, "verification")
        return SessionUser.model_validate(user), mail

    async def issue_challenge(
        self, user: User, state: AccountSecurity, purpose: EmailPurpose
    ) -> AccountEmail:
        token = f"{user.id}.{create_session_token()}"
        now = int(datetime.now(UTC).timestamp())
        lifetime = 24 * 3600 if purpose == "verification" else 30 * 60
        challenge = EmailChallenge(
            digest=digest_session_token(f"{purpose}:{token}"),
            expires_at=now + lifetime,
            resend_after=now + 60,
        )
        if purpose == "verification":
            state.verification = challenge
            path, subject, instruction = (
                "verify-email",
                "Verify your Studyflow email",
                "Open the link and confirm your registration password within 24 hours.",
            )
        else:
            state.reset = challenge
            path, subject, instruction = (
                "reset-password",
                "Reset your Studyflow password",
                "Open the link to choose a new password within 30 minutes.",
            )
        await self.repository.save_account_security(user.id, state)
        link = f"{self.settings.WEB_ORIGIN}/{path}#token={token}"
        return AccountEmail(
            user.email,
            subject,
            f"{instruction}\n\n{link}\n\nIf you did not request this, you can ignore this message.",
        )

    async def request_challenge(
        self, payload: EmailRequest, purpose: EmailPurpose
    ) -> AccountEmail | None:
        user = await self.repository.find_by_email(str(payload.email).lower(), lock=True)
        if user is None:
            return None
        state = await self.repository.account_security(user.id)
        if purpose == "verification" and state.email_verified:
            return None
        # An existing account's historical email was never proven. Require verification
        # before enabling recovery of its existing data. Fresh pending accounts have no access.
        if purpose == "reset" and not state.email_verified and not state.verification_required:
            return None
        previous = state.verification if purpose == "verification" else state.reset
        if previous and previous.resend_after > int(datetime.now(UTC).timestamp()):
            return None
        return await self.issue_challenge(user, state, purpose)

    async def validate_challenge(
        self, token: str, purpose: EmailPurpose
    ) -> tuple[User, AccountSecurity]:
        invalid = ApiError(400, "This link is invalid or has expired. Request a new email.")
        try:
            user_id = UUID(token.split(".", 1)[0])
        except ValueError as exc:
            raise invalid from exc
        user = await self.repository.lock_user(user_id)
        if user is None:
            raise invalid
        state = await self.repository.account_security(user.id)
        if purpose == "reset" and not state.email_verified and not state.verification_required:
            raise invalid
        challenge = state.verification if purpose == "verification" else state.reset
        if (
            challenge is None
            or challenge.expires_at <= int(datetime.now(UTC).timestamp())
            or not compare_digest(challenge.digest, digest_session_token(f"{purpose}:{token}"))
        ):
            raise invalid
        return user, state

    async def verify_email(self, payload: VerificationRequest) -> None:
        user, state = await self.validate_challenge(payload.token, "verification")
        if not await verify_password(payload.password, user.password_hash):
            raise ApiError(400, "The password is incorrect. Try again or reset your password.")
        state.email_verified = True
        state.verification_required = False
        state.verification = None
        await self.repository.save_account_security(user.id, state)

    async def reset_password(self, payload: PasswordResetRequest) -> None:
        user, state = await self.validate_challenge(payload.token, "reset")
        user.password_hash = await hash_password(payload.password)
        state.email_verified = True
        state.verification_required = False
        state.verification = None
        state.reset = None
        await self.repository.save_account_security(user.id, state)
        await self.repository.revoke_all(user.id)

    async def session_user(self, user: User) -> SessionUser:
        state = await self.repository.account_security(user.id)
        return SessionUser.model_validate(user).model_copy(
            update={"email_verified": state.email_verified}
        )

    async def login(self, payload: LoginRequest, old_token: str | None) -> tuple[SessionUser, str]:
        logger.info("session_creation_started")
        user = await self.repository.find_by_email(str(payload.email).lower(), lock=True)
        stored_hash = user.password_hash if user is not None else None
        valid = await verify_password(payload.password, stored_hash)
        if user is None or not valid:
            raise ApiError(401, "Invalid email or password.")
        state = await self.repository.account_security(user.id)
        if state.verification_required and not state.email_verified:
            raise ApiError(
                403,
                "Verify your email before signing in. You can request a new verification email.",
            )
        if old_token:
            await self.repository.revoke(digest_session_token(old_token))
        token = create_session_token()
        expires = datetime.now(UTC) + timedelta(seconds=self.settings.SESSION_MAX_AGE_SECONDS)
        await self.repository.add_session(digest_session_token(token), user.id, expires)
        return SessionUser.model_validate(user).model_copy(
            update={"email_verified": state.email_verified}
        ), token

    async def current_user(self, token: str | None) -> SessionUser:
        if not token or len(token) > 256:
            raise ApiError(401, "Please log in to continue.")
        resolved = await self.repository.resolve_user(digest_session_token(token))
        if resolved is None:
            raise ApiError(401, "Your sign-in has expired. Please log in again.")
        user, state = resolved
        if state.verification_required and not state.email_verified:
            raise ApiError(401, "Verify your email before signing in.")
        return SessionUser.model_validate(user).model_copy(
            update={"email_verified": state.email_verified}
        )

    async def logout(self, token: str | None) -> None:
        logger.info("session_revocation_started")
        if token:
            await self.repository.revoke(digest_session_token(token))

    async def update_profile(self, user: SessionUser, payload: ProfilePatch) -> SessionUser:
        logger.info("profile_update_started")
        changes = payload.model_dump(exclude_unset=True)
        updated = await self.repository.update_name(user.id, changes["name"])
        return await self.session_user(updated)
