"""Validation of IANA time zone names."""

from zoneinfo import ZoneInfo


def load_time_zone(name: str) -> ZoneInfo:
    """Return the zone, or raise ValueError when the name is unknown."""
    try:
        return ZoneInfo(name)
    except (OSError, ValueError, LookupError) as exc:
        raise ValueError("Unknown time zone.") from exc
