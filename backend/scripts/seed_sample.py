"""Publish one sample post for development, using the formatting guide as its text.

    uv run python -m scripts.seed_sample

Running it again changes nothing. Do not run it against the production database.
"""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import BACKEND_DIR
from app.db import get_engine
from app.models import Author, Draft, Post, Revision

SLUG = "sample-post"
GUIDE = BACKEND_DIR.parent / "frontend/content/posts/formatting-guide.md"
SAMPLE_GITHUB_ID = 0  # Not a real GitHub account.


def seed(db: Session) -> bool:
    """Return whether a post was created."""
    if db.scalar(select(Post.id).where(Post.slug == SLUG)):
        return False

    author = db.scalar(select(Author).where(Author.github_id == SAMPLE_GITHUB_ID))
    if author is None:
        author = Author(github_id=SAMPLE_GITHUB_ID, display_name="Sample Author")
        db.add(author)
        db.flush()

    post = Post(author_id=author.id, slug=SLUG)
    db.add(post)
    db.flush()

    _, _frontmatter, body = GUIDE.read_text(encoding="utf-8").split("---\n", 2)
    content = {
        "title": "Sample post",
        "description": "A development post that comes from the database.",
        "body_markdown": body.strip(),
    }
    revision = Revision(post_id=post.id, number=1, draft_version=1, **content)
    db.add_all([revision, Draft(post_id=post.id, version=1, tags=[], **content)])
    db.flush()

    post.live_revision_id = revision.id
    post.first_published_at = datetime.now(UTC)
    return True


if __name__ == "__main__":
    with Session(get_engine()) as session, session.begin():
        created = seed(session)
    print(f"Created /posts/{SLUG}" if created else f"/posts/{SLUG} already exists")
