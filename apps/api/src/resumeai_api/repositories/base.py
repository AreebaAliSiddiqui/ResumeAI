"""User-scoped SQLAlchemy repository base class.

Every read, update, and delete on user-owned entities MUST pass through a
``user_id`` filter so cross-tenant data access is prevented by construction.
"""

import uuid
from typing import Protocol, TypeVar

from sqlalchemy import select
from sqlalchemy.orm import Mapped, Session

from resumeai_api.db.base import Base


class UserOwnedModel(Protocol):
    """Structural protocol satisfied by all user-owned ORM models."""

    id: Mapped[uuid.UUID]
    user_id: Mapped[uuid.UUID]


ModelT = TypeVar("ModelT", bound=Base)


class UserScopedRepository[T: UserOwnedModel]:
    """Generic repository enforcing ``user_id`` isolation on every operation."""

    def __init__(self, session: Session, model: type[T]) -> None:
        self._session = session
        self._model = model

    def get(self, *, user_id: uuid.UUID, record_id: uuid.UUID) -> T | None:
        stmt = select(self._model).where(
            self._model.id == record_id,
            self._model.user_id == user_id,
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def list(self, *, user_id: uuid.UUID, limit: int = 100, offset: int = 0) -> list[T]:
        stmt = select(self._model).where(self._model.user_id == user_id).offset(offset).limit(limit)
        return list(self._session.execute(stmt).scalars().all())

    def create(self, *, user_id: uuid.UUID, record: T) -> T:
        if getattr(record, "user_id", None) not in (None, user_id):
            raise ValueError("Cannot create a record belonging to another user.")
        record.user_id = user_id  # type: ignore[assignment]
        self._session.add(record)
        self._session.flush()
        self._session.refresh(record)
        return record

    def update(
        self,
        *,
        user_id: uuid.UUID,
        record_id: uuid.UUID,
        values: dict[str, object],
    ) -> T | None:
        if "user_id" in values or "id" in values:
            raise ValueError("Updating immutable ownership or identity fields is forbidden.")
        record = self.get(user_id=user_id, record_id=record_id)
        if record is None:
            return None
        for key, value in values.items():
            if not hasattr(record, key):
                raise ValueError(f"Unknown field '{key}' for {self._model.__name__}.")
            setattr(record, key, value)
        self._session.flush()
        self._session.refresh(record)
        return record

    def delete(self, *, user_id: uuid.UUID, record_id: uuid.UUID) -> bool:
        record = self.get(user_id=user_id, record_id=record_id)
        if record is None:
            return False
        self._session.delete(record)
        self._session.flush()
        return True
