# Database

PostgreSQL, on Neon in production. The models are in `backend/app/models.py`.

| Tables | Purpose |
| --- | --- |
| `authors` | The owner, identified by their numeric GitHub ID |
| `sessions`, `login_attempts` | Signed-in browsers, stored as hashes, and sign-ins waiting for GitHub |
| `posts` | A post's identity: URL, first publication date, and which revision is live |
| `drafts` | The private text of each post, with a version number |
| `revisions`, `revision_tags`, `revision_media` | Published versions with their topics and images. Never edited |
| `tags` | Topic names and URLs |
| `media`, `draft_media` | Details of uploaded images, and which drafts use them |
| `cache_refreshes` | Page refreshes the site has not confirmed yet |
| `rate_limits` | Counters for sign-ins, uploads and publications |
| `audit_logs` | Who did what and when. No article text or secrets |

The database itself enforces the important rules: a URL is unique, a post can only point to its own revision, an archived post cannot be live, and one draft version cannot be published twice.

## Two connections

- `DATABASE_URL` goes through Neon's pooler and serves requests.
- `DATABASE_URL_UNPOOLED` connects directly and runs migrations.

## Changing the schema

From `backend/`:

    # 1. Change app/models.py, then generate a migration and read it carefully
    uv run alembic revision --autogenerate -m "Describe the change"
    # 2. Apply it to your development database
    uv run alembic upgrade head
    # 3. Write the matching SQL files and run the tests
    uv run python -m scripts.export_sql
    uv run pytest

`sql/` holds the SQL of each migration, for reading and review. Alembic applies the migrations and records which have run, so do not run those files by hand.

Never edit a migration that has reached production. Add a new one. Keep each change compatible with the version already running, because the database is updated before the API.

## A limited account for the API

`sql/roles.sql` creates `blog_api`, which cannot change tables, delete posts, or alter published versions and the audit log. A flaw in the API can then do less damage.

1. As the owner, run `psql "$DATABASE_URL_UNPOOLED" -f sql/roles.sql`.
2. Set its password: `ALTER ROLE blog_api WITH LOGIN PASSWORD '…';`
3. Use that account in the API's `DATABASE_URL`.

Keep the owner's connection out of the API project. Only the person running migrations needs it.

## Backup

Neon can restore recent history, but only for a limited time. Take your own copy before each migration and after publishing something you would not want to lose.

    pg_dump "$DATABASE_URL_UNPOOLED" --format=custom --no-owner --no-privileges --file=blog.dump

`pg_dump` must be at least as new as the server. The URL must start with `postgresql://`. The file contains private drafts, so encrypt it and keep it outside this repository.

This does not include images. They are in the Blob store, under `media/`, and need their own copy.

## Restore

Restore into a new, empty database first, never over the live one:

    pg_restore --no-owner --exit-on-error --dbname "$NEW_DATABASE_URL" blog.dump

Then check it:

1. `SELECT count(*) FROM posts;` and the same for `revisions` match the original.
2. `alembic current` shows the expected migration.
3. An API started against it shows an article with its images.

To switch over, run `sql/roles.sql` on the new database, change `DATABASE_URL` in the API project and redeploy.
