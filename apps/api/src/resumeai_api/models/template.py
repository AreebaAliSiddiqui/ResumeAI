"""Resume template model."""

from sqlalchemy import JSON, Boolean, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UUIDTimestampMixin

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")


class Template(UUIDTimestampMixin, Base):
    """Reusable visual layout template for rendering resumes."""

    __tablename__ = "templates"

    slug: Mapped[str] = mapped_column(String(100), nullable=False, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(
        String(64), nullable=False, default="classic", server_default="classic"
    )
    is_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    layout_config: Mapped[dict[str, object]] = mapped_column(
        JSON_TYPE, nullable=False, default=dict
    )
    preview_image_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
