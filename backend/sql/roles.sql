-- A limited database account for the running API. Migrations keep using the owner account.
--
-- Run once as the owner, after the migrations, then give the account a password:
--   ALTER ROLE blog_api WITH LOGIN PASSWORD '...';
-- Run the grants again after any migration that adds a table.
--
-- The account cannot change tables, delete articles, or alter published versions and the
-- audit log.

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'blog_api') THEN
        CREATE ROLE blog_api NOLOGIN;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO blog_api;

GRANT SELECT, INSERT ON
    authors, posts, drafts, revisions, tags, revision_tags, revision_media, audit_logs
    TO blog_api;
GRANT UPDATE ON authors, posts, drafts, tags TO blog_api;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    media, draft_media, sessions, login_attempts, rate_limits, cache_refreshes
    TO blog_api;
