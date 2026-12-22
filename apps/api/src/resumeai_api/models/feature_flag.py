"""Feature flag model."""

from sqlalchemy import Boolean, Integer, String, Text, false, text
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UUIDTimestampMixin


class FeatureFlag(UUIDTimestampMixin, Base):
    """Global feature flag configuration."""

    __tablename__ = "feature_flags"

    key: Mapped[str] = mapped_column(String(128), nullable=False, unique=True, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    rollout_percentage: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
