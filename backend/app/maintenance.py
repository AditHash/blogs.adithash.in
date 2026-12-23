"""Scheduled work, called once a day by Vercel Cron."""

import hmac
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Header
from pydantic import BaseModel
from sqlalchemy import delete

from app.auth import SettingsDep
from app.cache import WebsiteDep, deliver_refreshes, pending_refreshes
from app.db import Db
from app.errors import ApiError
from app.media import clean_up_media
from app.models import AuthorSession, CacheRefresh, LoginAttempt, RateLimit
from app.storage import StorageDep

router = APIRouter(prefix="/internal", include_in_schema=False)


class MaintenanceReport(BaseModel):
    pending_refreshes: int
    removed_images: int


@router.get("/maintenance")
def run_maintenance(
    db: Db,
    settings: SettingsDep,
    website: WebsiteDep,
    storage: StorageDep,
    authorization: Annotated[str, Header()] = "",
) -> MaintenanceReport:
    """Retry page refreshes and remove expired data. Vercel Cron can only send GET."""
    secret = settings.cron_secret
    expected = f"Bearer {secret.get_secret_value()}" if secret else None
    if not expected or not hmac.compare_digest(authorization.encode(), expected.encode()):
        raise ApiError(401, "unauthorized", "Not allowed")

    deliver_refreshes(db, website)
    now = datetime.now(UTC)
    db.execute(delete(LoginAttempt).where(LoginAttempt.expires_at < now))
    db.execute(delete(AuthorSession).where(AuthorSession.expires_at < now))
    db.execute(delete(RateLimit).where(RateLimit.window_start < now - timedelta(days=1)))
    db.execute(delete(CacheRefresh).where(CacheRefresh.completed_at < now - timedelta(days=30)))
    db.commit()
    removed = clean_up_media(db, storage)
    return MaintenanceReport(pending_refreshes=pending_refreshes(db), removed_images=removed)
