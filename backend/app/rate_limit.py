"""Request counters in PostgreSQL, because serverless instances do not share memory."""

import hashlib
import os
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import RateLimit


def client_address(request: Request) -> str:
    """The caller's address, hashed so that addresses are not stored in the clear."""
    address = request.client.host if request.client else "unknown"
    # Vercel sets this header itself. Anywhere else, a caller could make it up.
    if os.environ.get("VERCEL"):
        address = request.headers.get("x-vercel-forwarded-for", address)
    return hashlib.sha256(address.encode()).hexdigest()[:32]


def enforce(db: Session, name: str, caller: str, limit: int, window: timedelta) -> None:
    """Count one request, and refuse it once the caller passes the limit for this window."""
    now = datetime.now(UTC)
    seconds = int(window.total_seconds())
    window_start = datetime.fromtimestamp(now.timestamp() // seconds * seconds, UTC)

    statement = insert(RateLimit).values(key=f"{name}:{caller}", window_start=window_start, count=1)
    count = db.scalar(
        statement.on_conflict_do_update(
            index_elements=[RateLimit.key, RateLimit.window_start],
            set_={"count": RateLimit.count + 1},
        ).returning(RateLimit.count)
    )
    db.commit()
    if count > limit:
        wait = int((window_start + window - now).total_seconds()) + 1
        raise ApiError(
            429,
            "rate_limited",
            "Too many requests. Try again later",
            {"retry_after": wait},
            {"Retry-After": str(wait)},
        )
