from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select

from app.auth import require_session
from app.db import Db
from app.models import AuditLog, Draft
from app.posts import UtcDatetime

router = APIRouter(
    prefix="/admin/activity", tags=["admin activity"], dependencies=[Depends(require_session)]
)


class Activity(BaseModel):
    event: str
    created_at: UtcDatetime
    # Set when the event was about a post.
    post_title: str | None


@router.get("")
def recent_activity(db: Db) -> list[Activity]:
    """The owner's latest actions, and any refused sign-ins."""
    rows = db.execute(
        select(AuditLog.event, AuditLog.created_at, Draft.title)
        .outerjoin(Draft, Draft.post_id == AuditLog.target_id)
        .order_by(AuditLog.created_at.desc())
        .limit(20)
    )
    return [Activity(event=event, created_at=at, post_title=title) for event, at, title in rows]
