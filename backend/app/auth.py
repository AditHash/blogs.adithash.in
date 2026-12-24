"""Owner sign-in with GitHub, and the check that protects every private endpoint."""

import hashlib
import hmac
import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

import httpx2
from authlib.common.errors import AuthlibBaseError
from fastapi import APIRouter, Cookie, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import AuthSettings, get_auth_settings
from app.db import Db
from app.errors import ApiError
from app.github import GitHub, get_github
from app.models import AuditLog, Author, AuthorSession, LoginAttempt
from app.rate_limit import client_address, enforce

logger = logging.getLogger("app.auth")
router = APIRouter(prefix="/auth", tags=["auth"])

# The __Host- prefix makes browsers insist on HTTPS and this exact host.
SESSION_COOKIE = "__Host-session"
STATE_COOKIE = "__Host-login-state"
COOKIE_OPTIONS = {"path": "/", "secure": True, "httponly": True, "samesite": "lax"}

LOGIN_LIFETIME = timedelta(minutes=10)
LOGINS_PER_WINDOW = 20
SESSION_LIFETIME = timedelta(days=30)
SESSION_IDLE_LIMIT = timedelta(days=7)
# Recording every request would add a database write to each one.
LAST_SEEN_INTERVAL = timedelta(hours=1)

SettingsDep = Annotated[AuthSettings, Depends(get_auth_settings)]
GitHubDep = Annotated[GitHub, Depends(get_github)]


def hash_token(token: str) -> str:
    # A plain hash is enough because tokens are long and random, unlike passwords.
    return hashlib.sha256(token.encode()).hexdigest()


def csrf_token_for(session_token: str) -> str:
    """Tied to the session, so there is nothing extra to store or expire."""
    return hash_token(f"csrf:{session_token}")


def same(left: str, right: str) -> bool:
    """Compare without revealing, through timing, how much of a secret matched."""
    return hmac.compare_digest(left.encode(), right.encode())


def find_session(db: Session, token: str | None, owner_id: int) -> AuthorSession | None:
    if not token:
        return None
    now = datetime.now(UTC)
    return db.scalar(
        select(AuthorSession)
        .join(Author)
        .where(
            AuthorSession.token_hash == hash_token(token),
            AuthorSession.revoked_at.is_(None),
            AuthorSession.expires_at > now,
            AuthorSession.last_seen_at > now - SESSION_IDLE_LIMIT,
            Author.github_id == owner_id,
        )
    )


def revoke(db: Session, session: AuthorSession, owner_id: int) -> None:
    session.revoked_at = datetime.now(UTC)
    db.add(AuditLog(event="session.revoked", actor_github_id=owner_id, target_id=session.id))


def require_session(
    request: Request,
    db: Db,
    settings: SettingsDep,
    token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
) -> AuthorSession:
    """Allow only the signed-in owner. Anything that changes data also needs CSRF proof."""
    session = find_session(db, token, settings.owner_github_id)
    if session is None:
        raise ApiError(401, "sign_in_required", "Sign in required")

    if request.method not in ("GET", "HEAD"):
        origin = request.headers.get("origin", "")
        csrf_token = request.headers.get("x-csrf-token", "")
        if origin != settings.public_url or not same(csrf_token, csrf_token_for(token)):
            raise ApiError(403, "not_verified", "Request could not be verified")

    now = datetime.now(UTC)
    if now - session.last_seen_at > LAST_SEEN_INTERVAL:
        session.last_seen_at = now
        db.commit()
    return session


CurrentSession = Annotated[AuthorSession, Depends(require_session)]


class Me(BaseModel):
    display_name: str
    # Send this back as X-CSRF-Token on every request that changes data.
    csrf_token: str


@router.get("/github")
def start_login(request: Request, db: Db, github: GitHubDep) -> RedirectResponse:
    enforce(db, "login", client_address(request), LOGINS_PER_WINDOW, LOGIN_LIFETIME)
    now = datetime.now(UTC)
    state, code_verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    db.execute(delete(LoginAttempt).where(LoginAttempt.expires_at < now))
    db.add(
        LoginAttempt(
            state_hash=hash_token(state),
            code_verifier=code_verifier,
            expires_at=now + LOGIN_LIFETIME,
        )
    )
    db.commit()

    response = RedirectResponse(github.authorization_url(state, code_verifier), status_code=303)
    response.set_cookie(
        STATE_COOKIE, state, max_age=int(LOGIN_LIFETIME.total_seconds()), **COOKIE_OPTIONS
    )
    return response


@router.get("/github/callback")
def finish_login(
    db: Db,
    github: GitHubDep,
    settings: SettingsDep,
    code: Annotated[str | None, Query(max_length=500)] = None,
    state: Annotated[str | None, Query(max_length=500)] = None,
    state_cookie: Annotated[str | None, Cookie(alias=STATE_COOKIE)] = None,
    old_token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
) -> RedirectResponse:
    def back_to_dashboard(error: str | None = None) -> RedirectResponse:
        page = f"/admin/login?error={error}" if error else "/admin"
        response = RedirectResponse(settings.public_url + page, status_code=303)
        response.delete_cookie(STATE_COOKIE, **COOKIE_OPTIONS)
        return response

    # The cookie proves this browser started the sign-in, not someone who sent a link.
    if not state or not state_cookie or not same(state, state_cookie):
        return back_to_dashboard("expired")

    # Deleting and reading in one step means a state can never be used twice.
    attempt = db.execute(
        delete(LoginAttempt)
        .where(LoginAttempt.state_hash == hash_token(state))
        .returning(LoginAttempt.code_verifier, LoginAttempt.expires_at)
    ).one_or_none()
    db.commit()
    if attempt is None or attempt.expires_at < datetime.now(UTC):
        return back_to_dashboard("expired")
    if not code:
        return back_to_dashboard("cancelled")

    try:
        user = github.fetch_user(code, attempt.code_verifier)
    except (AuthlibBaseError, httpx2.HTTPError) as error:
        # The type only: the message could contain the code or token.
        logger.warning("GitHub sign-in failed: %s", type(error).__name__)
        return back_to_dashboard("failed")

    if user.id != settings.owner_github_id:
        db.add(AuditLog(event="login.refused", actor_github_id=user.id))
        db.commit()
        return back_to_dashboard("denied")

    author = db.scalar(select(Author).where(Author.github_id == user.id))
    if author is None:
        author = Author(github_id=user.id, display_name=user.name)
        db.add(author)
        db.flush()

    if old_session := find_session(db, old_token, user.id):
        revoke(db, old_session, user.id)

    token = secrets.token_urlsafe(32)
    session = AuthorSession(
        author_id=author.id,
        token_hash=hash_token(token),
        expires_at=datetime.now(UTC) + SESSION_LIFETIME,
    )
    db.add(session)
    db.flush()
    db.add(AuditLog(event="login.succeeded", actor_github_id=user.id, target_id=session.id))
    db.commit()

    response = back_to_dashboard()
    response.set_cookie(
        SESSION_COOKIE, token, max_age=int(SESSION_LIFETIME.total_seconds()), **COOKIE_OPTIONS
    )
    return response


@router.get("/me")
def me(
    db: Db, session: CurrentSession, token: Annotated[str, Cookie(alias=SESSION_COOKIE)]
) -> Me:
    author = db.get_one(Author, session.author_id)
    return Me(display_name=author.display_name, csrf_token=csrf_token_for(token))


@router.post("/logout", status_code=204)
def logout(db: Db, session: CurrentSession, settings: SettingsDep, response: Response) -> None:
    revoke(db, session, settings.owner_github_id)
    db.commit()
    response.delete_cookie(SESSION_COOKIE, **COOKIE_OPTIONS)
