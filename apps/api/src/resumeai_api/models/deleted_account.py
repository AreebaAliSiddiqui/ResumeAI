"""Accounts that were deleted."""

from datetime import datetime

from sqlalchemy import DateTime
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UUIDTimestampMixin


class DeletedAccount(UUIDTimestampMixin, Base):
    """The id of a deleted account, and nothing else about it.

    The worker uses it to remove files that were still being written during the deletion. After a
    restore from a backup, it tells which accounts have to be deleted again.
    """

    __tablename__ = "deleted_accounts"

    files_removed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
