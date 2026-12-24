BEGIN;

-- Running upgrade 6c503fa24fb6 -> 0643f39597ed

CREATE TABLE tags (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    slug TEXT NOT NULL, 
    name TEXT NOT NULL, 
    CONSTRAINT pk_tags PRIMARY KEY (id), 
    CONSTRAINT uq_tags_slug UNIQUE (slug)
);

CREATE TABLE revision_tags (
    revision_id UUID NOT NULL, 
    tag_id UUID NOT NULL, 
    position INTEGER NOT NULL, 
    CONSTRAINT pk_revision_tags PRIMARY KEY (revision_id, tag_id), 
    CONSTRAINT fk_revision_tags_revision_id_revisions FOREIGN KEY(revision_id) REFERENCES revisions (id), 
    CONSTRAINT fk_revision_tags_tag_id_tags FOREIGN KEY(tag_id) REFERENCES tags (id)
);

CREATE INDEX ix_revision_tags_tag_id ON revision_tags (tag_id);

ALTER TABLE revisions ADD CONSTRAINT uq_revisions_post_id_draft_version UNIQUE (post_id, draft_version);

UPDATE alembic_version SET version_num='0643f39597ed' WHERE alembic_version.version_num = '6c503fa24fb6';

COMMIT;
