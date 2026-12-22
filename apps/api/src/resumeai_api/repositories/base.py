"""User-scoped SQLAlchemy repository base class.

Every read, update, and delete on user-owned entities MUST pass through a
``user_id`` filter so cross-tenant data access is prevented by construction.
"""

import uuid
from datetime import datetime
from typing import Protocol, TypeVar

from sqlalchemy import inspect, select
from sqlalchemy.orm import Mapped, Session

from resumeai_api.db.base import Base

IMMUTABLE_FIELDS = frozenset({"id", "user_id", "created_at"})
MAX_LIST_LIMIT = 1000


class UserOwnedModel(Protocol):
    """Structural protocol satisfied by all user-owned ORM models."""

    id: Mapped[uuid.UUID]
    user_id: Mapped[uuid.UUID]
    created_at: Mapped[datetime]


ModelT = TypeVar("ModelT", bound=Base)


class UserScopedRepository[T: UserOwnedModel]:
    """Generic repository enforcing ``user_id`` isolation on every operation."""

    def __init__(self, session: Session, model: type[T]) -> None:
        self._session = session
        self._model = model
        self._allowed_update_fields = frozenset(
            set(inspect(model).column_attrs.keys()) - IMMUTABLE_FIELDS
        )

    def get(self, *, user_id: uuid.UUID, record_id: uuid.UUID) -> T | None:
        stmt = select(self._model).where(
            self._model.id == record_id,
            self._model.user_id == user_id,
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def list(self, *, user_id: uuid.UUID, limit: int = 100, offset: int = 0) -> list[T]:
        if limit < 1 or limit > MAX_LIST_LIMIT:
            raise ValueError(f"limit must be between 1 and {MAX_LIST_LIMIT}.")
        if offset < 0:
            raise ValueError("offset must be greater than or equal to 0.")
        stmt = (
            select(self._model)
            .where(self._model.user_id == user_id)
            .order_by(self._model.created_at.desc(), self._model.id.desc())
            .offset(offset)
            .limit(limit)
        )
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
        immutable_requested = IMMUTABLE_FIELDS.intersection(values)
        if immutable_requested:
            fields = ", ".join(sorted(immutable_requested))
            raise ValueError(f"Updating immutable fields is forbidden: {fields}.")
        invalid_fields = set(values) - self._allowed_update_fields
        if invalid_fields:
            fields = ", ".join(sorted(invalid_fields))
            raise ValueError(
                f"Unknown or non-writable field(s) for {self._model.__name__}: {fields}."
            )
        record = self.get(user_id=user_id, record_id=record_id)
        if record is None:
            return None
        for key, value in values.items():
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
