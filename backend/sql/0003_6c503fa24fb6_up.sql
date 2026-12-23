BEGIN;

-- Running upgrade 608af85d90e2 -> 6c503fa24fb6

CREATE TABLE drafts (
    post_id UUID NOT NULL, 
    title TEXT NOT NULL, 
    description TEXT NOT NULL, 
    body_markdown TEXT NOT NULL, 
    tags TEXT[] NOT NULL, 
    version INTEGER NOT NULL, 
    saved_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_drafts PRIMARY KEY (post_id), 
    CONSTRAINT ck_drafts_version_positive CHECK (version > 0), 
    CONSTRAINT fk_drafts_post_id_posts FOREIGN KEY(post_id) REFERENCES posts (id)
);

CREATE INDEX ix_drafts_saved_at ON drafts (saved_at);

ALTER TABLE posts ALTER COLUMN slug DROP NOT NULL;

ALTER TABLE posts ADD CONSTRAINT ck_posts_published_has_slug CHECK (first_published_at IS NULL OR slug IS NOT NULL);

ALTER TABLE revisions ADD COLUMN draft_version INTEGER DEFAULT '1' NOT NULL;

ALTER TABLE revisions ALTER COLUMN draft_version DROP DEFAULT;

INSERT INTO drafts (post_id, title, description, body_markdown, tags, version)
        SELECT DISTINCT ON (post_id) post_id, title, description, body_markdown, '{}'::text[], 1
        FROM revisions
        ORDER BY post_id, number DESC;

UPDATE alembic_version SET version_num='6c503fa24fb6' WHERE alembic_version.version_num = '608af85d90e2';

COMMIT;
