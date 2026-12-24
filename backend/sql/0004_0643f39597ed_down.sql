BEGIN;

-- Running downgrade 0643f39597ed -> 6c503fa24fb6

ALTER TABLE revisions DROP CONSTRAINT uq_revisions_post_id_draft_version;

DROP INDEX ix_revision_tags_tag_id;

DROP TABLE revision_tags;

DROP TABLE tags;

UPDATE alembic_version SET version_num='6c503fa24fb6' WHERE alembic_version.version_num = '0643f39597ed';

COMMIT;
