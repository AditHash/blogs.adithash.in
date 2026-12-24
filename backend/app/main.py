from fastapi import APIRouter, FastAPI
from pydantic import BaseModel

from app import activity, admin_posts, auth, maintenance, media, posts, tags
from app.auth import CurrentSession
from app.cache import WebsiteDep, deliver_refreshes, pending_refreshes
from app.config import get_settings
from app.db import Db
from app.errors import add_error_handlers
from app.observability import add_request_middleware, configure_logging

# Room for the longest allowed article. Images do not pass through JSON endpoints.
MAX_BODY_BYTES = 3 * 1024 * 1024

configure_logging()
is_development = get_settings().environment == "development"

app = FastAPI(
    title="blogs.adithash.in API",
    max_body_size=MAX_BODY_BYTES,
    # The interactive documentation is only for local work.
    docs_url="/docs" if is_development else None,
    redoc_url=None,
    openapi_url="/openapi.json" if is_development else None,
)
add_error_handlers(app)
add_request_middleware(app)

api = APIRouter(prefix="/api/v1")


@api.get("/health", tags=["health"])
def health() -> dict[str, str]:
    """Report that the process is up. Deliberately does not touch the database."""
    return {"status": "ok"}


class RefreshState(BaseModel):
    refresh_pending: bool


@api.post("/admin/cache/refresh", tags=["admin cache"])
def retry_refresh(db: Db, _: CurrentSession, website: WebsiteDep) -> RefreshState:
    """Try again to update public pages that did not confirm a refresh."""
    deliver_refreshes(db, website)
    return RefreshState(refresh_pending=pending_refreshes(db) > 0)


for module_router in (
    posts.router,
    tags.router,
    media.public_router,
    auth.router,
    admin_posts.router,
    media.admin_router,
    activity.router,
    maintenance.router,
):
    api.include_router(module_router)
app.include_router(api)
