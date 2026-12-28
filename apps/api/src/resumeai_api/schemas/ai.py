"""Schemas for AI usage limits and the Privacy Shield."""

from datetime import datetime

from pydantic import BaseModel


class AiUsageResponse(BaseModel):
    """AI runs used today and when the count starts again."""

    limit: int
    used: int
    remaining: int
    resets_at: datetime


class PrivacyReport(BaseModel):
    """What was hidden from the AI provider, and the text that it received instead."""

    # Number of different values by kind, such as {"person": 1, "email": 2}.
    redactions: dict[str, int]
    provider: str
    model: str
    sent_text: str
