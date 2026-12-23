"""Simultaneous requests on separate connections, which the rolled-back `db` cannot show."""

from concurrent.futures import ThreadPoolExecutor

import httpx2
import pytest
from conftest import OWNER_ID, signed_in_client
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.cache import Website, get_website
from app.config import get_auth_settings
from app.db import get_db
from app.main import app
from app.models import Author, Base

URL = "/api/v1/admin/posts"
CLICKS = 5


@pytest.fixture
def owner(engine, auth_settings, website):
    def separate_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = separate_session
    app.dependency_overrides[get_auth_settings] = lambda: auth_settings
    app.dependency_overrides[get_website] = lambda: Website(
        auth_settings, httpx2.MockTransport(website)
    )
    try:
        with Session(engine) as session:
            author = Author(github_id=OWNER_ID, display_name="Owner")
            session.add(author)
            session.flush()
            client = signed_in_client(session, author)
            session.commit()
        yield client
    finally:
        app.dependency_overrides.clear()
        # These rows were really committed, so remove them for the other tests.
        with engine.begin() as connection:
            connection.execute(text(f"TRUNCATE {', '.join(Base.metadata.tables)}"))


def at_once(request):
    with ThreadPoolExecutor(CLICKS) as pool:
        return [f.result() for f in [pool.submit(request, n) for n in range(CLICKS)]]


def test_simultaneous_saves_keep_exactly_one(owner):
    post = owner.post(URL, json={}).json()
    url = f"{URL}/{post['id']}"
    responses = at_once(lambda n: owner.patch(url, json={"version": 1, "title": f"Tab {n}"}))

    assert sorted(r.status_code for r in responses) == [200] + [409] * (CLICKS - 1)
    winner = next(r for r in responses if r.status_code == 200).json()
    assert owner.get(url).json() == winner


def test_simultaneous_publishes_create_one_revision(owner):
    content = {"slug": "a", "title": "T", "description": "D", "body_markdown": "B", "tags": ["AI"]}
    url = f"{URL}/{owner.post(URL, json=content).json()['id']}"
    responses = at_once(lambda n: owner.post(f"{url}/publish", json={"version": 1}))

    assert [r.status_code for r in responses] == [200] * CLICKS
    assert len(owner.get(f"{url}/revisions").json()) == 1
