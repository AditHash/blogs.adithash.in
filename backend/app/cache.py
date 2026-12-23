"""Tells the website to rebuild cached pages after a publication change.

The request is saved in the same transaction as the change, so it cannot be lost. It is
sent straight after the commit, and retried later if the website does not confirm it.
"""

import logging
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from typing import Annotated

import httpx2
from fastapi import Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import AuthSettings, get_auth_settings
from app.models import CacheRefresh

logger = logging.getLogger("app.cache")

# Every public page and feed is built from the same published posts.
CONTENT_TAG = "content"
BATCH_SIZE = 50
LONGEST_WAIT = timedelta(hours=1)


class Website:
    def __init__(self, settings: AuthSettings, transport: httpx2.BaseTransport | None = None):
        self._settings = settings
        self._transport = transport  # Tests replace the network here.

    def refresh(self, tags: list[str]) -> bool:
        """Ask the website to drop cached pages, and return whether it confirmed."""
        secret = self._settings.revalidate_secret
        if secret is None:
            logger.warning("REVALIDATE_SECRET is not set, so cached pages were not refreshed")
            return False
        try:
            with httpx2.Client(timeout=5, transport=self._transport) as client:
                response = client.post(
                    f"{self._settings.public_url}/api/revalidate",
                    json={"tags": tags},
                    headers={"Authorization": f"Bearer {secret.get_secret_value()}"},
                )
            response.raise_for_status()
        except httpx2.HTTPError as error:
            logger.warning("page refresh failed: %s", type(error).__name__)
            return False
        return True


def get_website(settings: Annotated[AuthSettings, Depends(get_auth_settings)]) -> Website:
    return Website(settings)


WebsiteDep = Annotated[Website, Depends(get_website)]


def queue_refresh(db: Session, media_ids: Iterable[uuid.UUID] = ()) -> None:
    """Record that public pages changed. Call before committing the change itself."""
    tags = [CONTENT_TAG, *sorted(f"media:{media_id}" for media_id in media_ids)]
    db.add(CacheRefresh(tags=tags))


def pending_refreshes(db: Session) -> int:
    return db.scalar(
        select(func.count()).select_from(CacheRefresh).where(CacheRefresh.completed_at.is_(None))
    )


def deliver_refreshes(db: Session, website: Website, *, only_due: bool = False) -> None:
    """Send waiting requests. A failure waits longer each time before it is due again."""
    now = datetime.now(UTC)
    query = select(CacheRefresh).where(CacheRefresh.completed_at.is_(None))
    if only_due:
        query = query.where(CacheRefresh.next_attempt_at <= now)
    waiting = db.scalars(
        query.order_by(CacheRefresh.created_at)
        .limit(BATCH_SIZE)
        .with_for_update(skip_locked=True)
    ).all()
    if waiting:
        confirmed = website.refresh(sorted({tag for item in waiting for tag in item.tags}))
        for item in waiting:
            item.attempts += 1
            if confirmed:
                item.completed_at = now
            else:
                item.next_attempt_at = now + min(
                    timedelta(minutes=2 ** min(item.attempts, 10)), LONGEST_WAIT
                )
    db.commit()
