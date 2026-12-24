import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ApiError
from app.models.auth_session import AuthSession
from app.models.settings import ACCOUNT_SECURITY_KEY, Settings
from app.models.user import User
from app.schemas.auth import AccountSecurity

logger = logging.getLogger("studyflow.repositories.auth")


class AuthRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def find_by_email(self, email: str, *, lock: bool = False) -> User | None:
        logger.debug("repository_operation operation=find_by_email")
        statement = select(User).where(User.email == email)
        return await self.session.scalar(statement.with_for_update() if lock else statement)

    async def lock_user(self, user_id: UUID) -> User | None:
        return await self.session.scalar(select(User).where(User.id == user_id).with_for_update())

    async def account_security(self, user_id: UUID) -> AccountSecurity:
        state = await self.session.scalar(
            select(Settings.preferences[ACCOUNT_SECURITY_KEY]).where(Settings.user_id == user_id)
        )
        return AccountSecurity.model_validate(state or {})

    async def save_account_security(self, user_id: UUID, state: AccountSecurity) -> None:
        statement = insert(Settings).values(
            user_id=user_id,
            theme="light",
            preferences={ACCOUNT_SECURITY_KEY: state.model_dump(mode="json")},
        )
        await self.session.execute(
            statement.on_conflict_do_update(
                index_elements=[Settings.user_id],
                set_={"preferences": Settings.preferences.op("||")(statement.excluded.preferences)},
            )
        )

    async def revoke_all(self, user_id: UUID) -> None:
        await self.session.execute(delete(AuthSession).where(AuthSession.user_id == user_id))

    async def create_user(self, name: str, email: str, password_hash: str) -> User:
        logger.debug("repository_operation operation=create_user")
        user = User(name=name, email=email, password_hash=password_hash)
        self.session.add(user)
        await self.session.flush()
        return user

    async def add_session(self, token_hash: str, user_id: UUID, expires_at: datetime) -> None:
        logger.debug("repository_operation operation=add_session")
        self.session.add(AuthSession(token_hash=token_hash, user_id=user_id, expires_at=expires_at))
        await self.session.flush()

    async def resolve_user(self, token_hash: str) -> tuple[User, AccountSecurity] | None:
        logger.debug("repository_operation operation=resolve_user")
        row = (
            await self.session.execute(
                select(User, Settings.preferences[ACCOUNT_SECURITY_KEY])
                .join(AuthSession, AuthSession.user_id == User.id)
                .outerjoin(Settings, Settings.user_id == User.id)
                .where(
                    AuthSession.token_hash == token_hash,
                    AuthSession.expires_at > datetime.now(UTC),
                )
            )
        ).one_or_none()
        return (row[0], AccountSecurity.model_validate(row[1] or {})) if row else None

    async def revoke(self, token_hash: str) -> None:
        logger.debug("repository_operation operation=revoke")
        await self.session.execute(delete(AuthSession).where(AuthSession.token_hash == token_hash))

    async def update_name(self, user_id: UUID, name: str) -> User:
        logger.debug("repository_operation operation=update_profile")
        user = await self.session.scalar(select(User).where(User.id == user_id).with_for_update())
        if user is None:
            raise ApiError(401, "Please log in to continue.")
        user.name = name
        await self.session.flush()
        return user
