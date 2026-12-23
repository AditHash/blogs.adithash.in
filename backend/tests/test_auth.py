from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import httpx2
import pytest
from authlib.oauth2.rfc7636 import create_s256_code_challenge
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.auth import SESSION_COOKIE, STATE_COOKIE, hash_token
from app.config import AuthSettings, get_auth_settings
from app.db import get_db
from app.github import GitHub, get_github
from app.main import app
from app.models import AuditLog, Author, AuthorSession, LoginAttempt

SITE = "https://blog.test"
OWNER_ID = 42


class FakeGitHub:
    """Stands in for GitHub's servers and records what they were sent."""

    def __init__(self):
        self.user = {"id": OWNER_ID, "login": "owner", "name": "The Owner"}
        self.token_response = {"access_token": "provider-token", "token_type": "bearer"}
        self.token_request = None

    def __call__(self, request):
        if request.url.path == "/login/oauth/access_token":
            self.token_request = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
            return httpx2.Response(200, json=self.token_response)
        assert request.headers["authorization"] == "Bearer provider-token"
        return httpx2.Response(200, json=self.user)


@pytest.fixture
def github():
    return FakeGitHub()


@pytest.fixture
def client(db, github):
    settings = AuthSettings(
        _env_file=None,
        public_url=SITE,
        github_client_id="client-id",
        github_client_secret="client-secret",
        owner_github_id=OWNER_ID,
    )
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_auth_settings] = lambda: settings
    app.dependency_overrides[get_github] = lambda: GitHub(settings, httpx2.MockTransport(github))
    yield TestClient(app, base_url=SITE, follow_redirects=False)
    app.dependency_overrides.clear()


def start(client):
    """Begin signing in and return the parameters sent to GitHub."""
    response = client.get("/api/v1/auth/github")
    assert response.status_code == 303
    return {k: v[0] for k, v in parse_qs(urlsplit(response.headers["location"]).query).items()}


def finish(client, state, code="one-time-code"):
    return client.get("/api/v1/auth/github/callback", params={"code": code, "state": state})


def sign_in(client):
    response = finish(client, start(client)["state"])
    assert response.headers["location"] == f"{SITE}/admin"
    return response


def assert_not_signed_in(client, response, error):
    assert response.headers["location"] == f"{SITE}/admin?login_error={error}"
    assert SESSION_COOKIE not in client.cookies
    assert client.get("/api/v1/auth/me").status_code == 401


def write_headers(client, **changes):
    token = client.get("/api/v1/auth/me").json()["csrf_token"]
    return {"Origin": SITE, "X-CSRF-Token": token} | changes


def events(db):
    return db.scalars(select(AuditLog.event).order_by(AuditLog.event)).all()


def test_owner_can_sign_in(client, db):
    response = sign_in(client)

    cookie = next(c for c in response.headers.get_list("set-cookie") if SESSION_COOKIE in c)
    for attribute in ("HttpOnly", "Secure", "SameSite=lax", "Path=/"):
        assert attribute in cookie

    me = client.get("/api/v1/auth/me")
    assert me.json()["display_name"] == "The Owner"
    assert me.headers["cache-control"] == "no-store"
    assert events(db) == ["login.succeeded"]


def test_login_uses_pkce_and_asks_for_no_permissions(client, github):
    sent = start(client)
    assert sent["code_challenge_method"] == "S256"
    assert sent["redirect_uri"] == f"{SITE}/api/v1/auth/github/callback"
    assert not sent.get("scope")

    finish(client, sent["state"])
    verifier = github.token_request["code_verifier"]
    assert create_s256_code_challenge(verifier) == sent["code_challenge"]


def test_only_hashes_are_stored(client, db):
    state = start(client)["state"]
    assert db.scalars(select(LoginAttempt.state_hash)).all() == [hash_token(state)]
    finish(client, state)
    token = client.cookies[SESSION_COOKIE]
    assert db.scalars(select(AuthorSession.token_hash)).all() == [hash_token(token)]


def test_another_github_user_is_refused(client, db, github):
    # Same name and login as the owner. Only the numeric ID differs.
    github.user = github.user | {"id": 43}
    assert_not_signed_in(client, finish(client, start(client)["state"]), "denied")
    assert events(db) == ["login.refused"]
    assert db.scalars(select(Author)).all() == []


def test_state_must_match_the_browser(client):
    # An attacker's valid state, opened in a browser that never started signing in.
    state = start(client)["state"]
    client.cookies.clear()
    assert_not_signed_in(client, finish(client, state), "expired")


def test_state_works_only_once(client):
    state = start(client)["state"]
    finish(client, state)
    client.cookies.clear()
    client.cookies.set(STATE_COOKIE, state)
    assert_not_signed_in(client, finish(client, state), "expired")


def test_old_login_attempt_is_refused(client, db):
    state = start(client)["state"]
    db.scalars(select(LoginAttempt)).one().expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.flush()
    assert_not_signed_in(client, finish(client, state), "expired")


def test_cancelling_on_github(client):
    state = start(client)["state"]
    response = client.get(
        "/api/v1/auth/github/callback", params={"error": "access_denied", "state": state}
    )
    assert_not_signed_in(client, response, "cancelled")


def test_github_rejecting_the_code(client, github):
    github.token_response = {"error": "bad_verification_code"}
    assert_not_signed_in(client, finish(client, start(client)["state"]), "failed")


@pytest.mark.parametrize(
    "change",
    [
        {"expires_at": timedelta(seconds=-1)},
        {"last_seen_at": timedelta(days=-7, seconds=-1)},
        {"revoked_at": timedelta(0)},
    ],
)
def test_ended_sessions_are_refused(client, db, change):
    sign_in(client)
    session = db.scalars(select(AuthorSession)).one()
    for field, offset in change.items():
        setattr(session, field, datetime.now(UTC) + offset)
    db.flush()
    assert client.get("/api/v1/auth/me").status_code == 401


def test_activity_extends_the_idle_limit(client, db):
    sign_in(client)
    session = db.scalars(select(AuthorSession)).one()
    session.last_seen_at = datetime.now(UTC) - timedelta(days=6)
    db.flush()
    assert client.get("/api/v1/auth/me").status_code == 200
    assert datetime.now(UTC) - session.last_seen_at < timedelta(minutes=1)


def test_made_up_session_is_refused(client):
    client.cookies.set(SESSION_COOKIE, "guess")
    assert client.get("/api/v1/auth/me").status_code == 401


def test_signing_in_again_replaces_the_session(client):
    sign_in(client)
    old = client.cookies[SESSION_COOKIE]
    sign_in(client)
    assert client.cookies[SESSION_COOKIE] != old
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, old)
    assert client.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize(
    "changes",
    [
        {"Origin": "https://evil.test"},
        {"Origin": ""},
        {"X-CSRF-Token": "wrong"},
        {"X-CSRF-Token": ""},
    ],
)
def test_cross_site_writes_are_refused(client, changes):
    sign_in(client)
    headers = write_headers(client, **changes)
    assert client.post("/api/v1/auth/logout", headers=headers).status_code == 403
    assert client.get("/api/v1/auth/me").status_code == 200


def test_logout_ends_the_session_on_the_server(client, db):
    sign_in(client)
    token = client.cookies[SESSION_COOKIE]
    assert client.post("/api/v1/auth/logout", headers=write_headers(client)).status_code == 204
    assert SESSION_COOKIE not in client.cookies

    client.cookies.set(SESSION_COOKIE, token)
    assert client.get("/api/v1/auth/me").status_code == 401
    assert events(db) == ["login.succeeded", "session.revoked"]
