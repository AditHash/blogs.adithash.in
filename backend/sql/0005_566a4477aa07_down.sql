BEGIN;

-- Running downgrade 566a4477aa07 -> 0643f39597ed

ALTER TABLE revisions DROP CONSTRAINT fk_revisions_cover_media_id_media;

DROP INDEX ix_revisions_search_vector;

ALTER TABLE revisions DROP COLUMN search_vector;

ALTER TABLE revisions DROP COLUMN cover_alt;

ALTER TABLE revisions DROP COLUMN cover_media_id;

DROP INDEX ix_posts_featured;

ALTER TABLE posts DROP COLUMN featured;

ALTER TABLE drafts DROP CONSTRAINT fk_drafts_cover_media_id_media;

ALTER TABLE drafts DROP COLUMN cover_alt;

ALTER TABLE drafts DROP COLUMN cover_media_id;

DROP INDEX ix_revision_media_media_id;

DROP TABLE revision_media;

DROP INDEX ix_draft_media_media_id;

DROP TABLE draft_media;

DROP INDEX ix_media_created_at;

DROP INDEX ix_media_author_id;

DROP TABLE media;

DROP TABLE rate_limits;

DROP INDEX ix_cache_refreshes_waiting;

DROP TABLE cache_refreshes;

UPDATE alembic_version SET version_num='0643f39597ed' WHERE alembic_version.version_num = '566a4477aa07';

COMMIT;
