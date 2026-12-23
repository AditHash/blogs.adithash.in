BEGIN;

-- Running downgrade 6c503fa24fb6 -> 608af85d90e2

ALTER TABLE revisions DROP COLUMN draft_version;

ALTER TABLE posts DROP CONSTRAINT ck_posts_published_has_slug;

ALTER TABLE posts ALTER COLUMN slug SET NOT NULL;

DROP INDEX ix_drafts_saved_at;

DROP TABLE drafts;

UPDATE alembic_version SET version_num='608af85d90e2' WHERE alembic_version.version_num = '6c503fa24fb6';

COMMIT;
