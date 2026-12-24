BEGIN;

-- Running downgrade 2b350de60860 -> 

ALTER TABLE posts DROP CONSTRAINT fk_posts_live_revision;

DROP TABLE revisions;

DROP INDEX ix_posts_live_by_date;

DROP INDEX ix_posts_author_id;

DROP TABLE posts;

DROP TABLE authors;

DELETE FROM alembic_version WHERE alembic_version.version_num = '2b350de60860';

COMMIT;
