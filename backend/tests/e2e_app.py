"""The real API for browser tests, with an empty test database and a pretend GitHub.

    uv run uvicorn tests.e2e_app:app --port 8100

Everything in TEST_DATABASE_URL is deleted at startup, so its name must end in _test.
"""

import os
import tempfile
from pathlib import Path
from urllib.parse import parse_qs

import httpx2
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, make_url, text

OWNER_ID = 42
SECRET = "only-for-local-browser-tests-0123456789"

database_url = os.environ["TEST_DATABASE_URL"]
if not (make_url(database_url).database or "").endswith("_test"):
    raise SystemExit("TEST_DATABASE_URL must name a database ending in _test")
# Every setting is replaced, so nothing from backend/.env can be used by accident.
os.environ |= {
    "ENVIRONMENT": "development",
    "DATABASE_URL": database_url,
    "DATABASE_URL_UNPOOLED": "",
    "PUBLIC_URL": os.environ.get("E2E_PUBLIC_URL", "http://localhost:3100"),
    "GITHUB_CLIENT_ID": "pretend-client",
    "GITHUB_CLIENT_SECRET": "pretend-secret",
    "OWNER_GITHUB_ID": str(OWNER_ID),
    "REVALIDATE_SECRET": SECRET,
    "CRON_SECRET": SECRET,
    "BLOB_READ_WRITE_TOKEN": "",
}

from app.config import BACKEND_DIR, get_auth_settings  # noqa: E402
from app.github import GitHub, get_github  # noqa: E402
from app.main import app  # noqa: E402
from app.storage import LocalStorage, get_storage  # noqa: E402


def pretend_github(request: httpx2.Request) -> httpx2.Response:
    """The one-time code decides who signs in: "owner", or anyone else."""
    if request.url.path == "/login/oauth/access_token":
        code = parse_qs(request.content.decode())["code"][0]
        return httpx2.Response(200, json={"access_token": code, "token_type": "bearer"})
    is_owner = request.headers["authorization"] == "Bearer owner"
    return httpx2.Response(200, json={"id": OWNER_ID if is_owner else 7, "login": "aditya"})


config = Config(BACKEND_DIR / "alembic.ini")
config.attributes["database_url"] = database_url
engine = create_engine(database_url)
with engine.begin() as connection:
    connection.execute(text("DROP SCHEMA public CASCADE"))
    connection.execute(text("CREATE SCHEMA public"))
engine.dispose()
command.upgrade(config, "head")

storage = LocalStorage(Path(tempfile.mkdtemp(prefix="blog-e2e-")))
app.dependency_overrides[get_storage] = lambda: storage
app.dependency_overrides[get_github] = lambda: GitHub(
    get_auth_settings(), httpx2.MockTransport(pretend_github)
)
