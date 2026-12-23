import json
import os
from datetime import UTC, datetime

# Set before the app is imported, so tests can never reach the database in backend/.env.
os.environ |= {
    "DATABASE_URL": "postgresql+psycopg://unused.invalid/unused",
    "ENVIRONMENT": "development",
}

import httpx2
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from helpers import upload
from sqlalchemy import create_engine, make_url
from sqlalchemy.orm import Session

from app.auth import SESSION_COOKIE, SESSION_LIFETIME, csrf_token_for, hash_token
from app.cache import Website, get_website
from app.config import BACKEND_DIR, AuthSettings, get_auth_settings
from app.db import get_db
from app.main import app
from app.models import Author, AuthorSession
from app.storage import LocalStorage, get_storage

SITE = "https://blog.test"
OWNER_ID = 42


@pytest.fixture(scope="session")
def alembic_config():
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.fail("Set TEST_DATABASE_URL to a local PostgreSQL database ending in _test")
    # These tests drop every table, so refuse anything that is not clearly a test database.
    if not (make_url(url).database or "").endswith("_test"):
        pytest.fail("TEST_DATABASE_URL must name a database ending in _test")

    config = Config(BACKEND_DIR / "alembic.ini")
    config.attributes["database_url"] = url
    return config


@pytest.fixture(scope="session")
def engine(alembic_config):
    """Rebuild the test database through the real migrations, down and back up."""
    command.upgrade(alembic_config, "head")
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
    engine = create_engine(alembic_config.attributes["database_url"])
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine):
    """A session whose changes are rolled back after each test."""
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint") as session:
            yield session
        transaction.rollback()


@pytest.fixture
def author(db):
    author = Author(github_id=OWNER_ID, display_name="Test Author")
    db.add(author)
    db.flush()
    return author


@pytest.fixture
def auth_settings():
    return AuthSettings(
        _env_file=None,
        public_url=SITE,
        github_client_id="client-id",
        github_client_secret="client-secret",
        owner_github_id=OWNER_ID,
        revalidate_secret="r" * 32,
        cron_secret="c" * 32,
    )


class FakeWebsite:
    """Stands in for the Next.js refresh endpoint and records what it was asked to drop."""

    def __init__(self):
        self.online = True
        self.refreshed = []

    def __call__(self, request):
        assert request.url == f"{SITE}/api/revalidate"
        assert request.headers["authorization"] == "Bearer " + "r" * 32
        if not self.online:
            return httpx2.Response(503)
        self.refreshed.append(json.loads(request.content)["tags"])
        return httpx2.Response(200)


@pytest.fixture
def website():
    return FakeWebsite()


@pytest.fixture
def storage(tmp_path):
    return LocalStorage(tmp_path)


@pytest.fixture
def client(db, auth_settings, website, storage):
    """A signed-out visitor."""
    app.dependency_overrides[get_website] = lambda: Website(
        auth_settings, httpx2.MockTransport(website)
    )
    app.dependency_overrides[get_storage] = lambda: storage
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_auth_settings] = lambda: auth_settings
    yield TestClient(app, base_url=SITE, follow_redirects=False)
    app.dependency_overrides.clear()


def signed_in_client(db, author):
    token = "test-session-token"
    db.add(
        AuthorSession(
            author_id=author.id,
            token_hash=hash_token(token),
            expires_at=datetime.now(UTC) + SESSION_LIFETIME,
        )
    )
    db.flush()
    signed_in = TestClient(app, base_url=SITE, follow_redirects=False)
    signed_in.cookies.set(SESSION_COOKIE, token)
    signed_in.headers.update({"Origin": SITE, "X-CSRF-Token": csrf_token_for(token)})
    return signed_in


@pytest.fixture
def owner(client, db, author):
    """The signed-in owner, sending valid CSRF headers."""
    return signed_in_client(db, author)


@pytest.fixture
def image(owner):
    media_id, response = upload(owner)
    assert response.json() == {"id": media_id, "width": 80, "height": 40}
    return media_id
