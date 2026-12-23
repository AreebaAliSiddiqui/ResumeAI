"""Feature flag evaluation helper."""

import hashlib
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.models.feature_flag import FeatureFlag


def is_enabled(
    session: Session,
    flag_key: str,
    user_id: uuid.UUID | None = None,
) -> bool:
    """Return whether ``flag_key`` is enabled for ``user_id``.

    - Missing or disabled flags return ``False``.
    - ``rollout_percentage >= 100`` returns ``True``.
    - ``rollout_percentage <= 0`` returns ``False``.
    - Partial rollouts use deterministic SHA-256 bucketing on ``flag_key:user_id``.
    """
    stmt = select(FeatureFlag).where(FeatureFlag.key == flag_key)
    flag = session.execute(stmt).scalar_one_or_none()
    if flag is None or not flag.enabled:
        return False
    if flag.rollout_percentage >= 100:
        return True
    if flag.rollout_percentage <= 0 or user_id is None:
        return False

    digest = hashlib.sha256(f"{flag_key}:{user_id}".encode()).digest()
    bucket = int.from_bytes(digest[:4], "big") % 100
    return bucket < flag.rollout_percentage
