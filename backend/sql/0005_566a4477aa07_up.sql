BEGIN;

-- Running upgrade 0643f39597ed -> 566a4477aa07

CREATE TABLE cache_refreshes (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    tags TEXT[] NOT NULL, 
    attempts INTEGER DEFAULT '0' NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    next_attempt_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    completed_at TIMESTAMP WITH TIME ZONE, 
    CONSTRAINT pk_cache_refreshes PRIMARY KEY (id)
);

CREATE INDEX ix_cache_refreshes_waiting ON cache_refreshes (created_at) WHERE completed_at IS NULL;

CREATE TABLE rate_limits (
    key TEXT NOT NULL, 
    window_start TIMESTAMP WITH TIME ZONE NOT NULL, 
    count INTEGER NOT NULL, 
    CONSTRAINT pk_rate_limits PRIMARY KEY (key, window_start)
);

CREATE TABLE media (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    author_id UUID NOT NULL, 
    status TEXT NOT NULL, 
    staged BOOLEAN NOT NULL, 
    width INTEGER, 
    height INTEGER, 
    variants JSONB DEFAULT '{}' NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_media PRIMARY KEY (id), 
    CONSTRAINT ck_media_ready_has_dimensions CHECK (status <> 'ready' OR (coalesce(width, 0) > 0 AND coalesce(height, 0) > 0)), 
    CONSTRAINT ck_media_known_status CHECK (status IN ('pending', 'ready', 'failed')), 
    CONSTRAINT fk_media_author_id_authors FOREIGN KEY(author_id) REFERENCES authors (id)
);

CREATE INDEX ix_media_author_id ON media (author_id);

CREATE INDEX ix_media_created_at ON media (created_at);

CREATE TABLE draft_media (
    post_id UUID NOT NULL, 
    media_id UUID NOT NULL, 
    CONSTRAINT pk_draft_media PRIMARY KEY (post_id, media_id), 
    CONSTRAINT fk_draft_media_media_id_media FOREIGN KEY(media_id) REFERENCES media (id), 
    CONSTRAINT fk_draft_media_post_id_posts FOREIGN KEY(post_id) REFERENCES posts (id)
);

CREATE INDEX ix_draft_media_media_id ON draft_media (media_id);

CREATE TABLE revision_media (
    revision_id UUID NOT NULL, 
    media_id UUID NOT NULL, 
    CONSTRAINT pk_revision_media PRIMARY KEY (revision_id, media_id), 
    CONSTRAINT fk_revision_media_media_id_media FOREIGN KEY(media_id) REFERENCES media (id), 
    CONSTRAINT fk_revision_media_revision_id_revisions FOREIGN KEY(revision_id) REFERENCES revisions (id)
);

CREATE INDEX ix_revision_media_media_id ON revision_media (media_id);

ALTER TABLE drafts ADD COLUMN cover_media_id UUID;

ALTER TABLE drafts ADD COLUMN cover_alt TEXT DEFAULT '' NOT NULL;

ALTER TABLE drafts ADD CONSTRAINT fk_drafts_cover_media_id_media FOREIGN KEY(cover_media_id) REFERENCES media (id);

ALTER TABLE posts ADD COLUMN featured BOOLEAN DEFAULT false NOT NULL;

CREATE UNIQUE INDEX ix_posts_featured ON posts (featured) WHERE featured;

ALTER TABLE revisions ADD COLUMN cover_media_id UUID;

ALTER TABLE revisions ADD COLUMN cover_alt TEXT DEFAULT '' NOT NULL;

ALTER TABLE revisions ADD COLUMN search_vector TSVECTOR GENERATED ALWAYS AS (setweight(to_tsvector('english'::regconfig, title), 'A') || setweight(to_tsvector('english'::regconfig, description), 'B') || to_tsvector('english'::regconfig, left(body_markdown, 200000))) STORED NOT NULL;

CREATE INDEX ix_revisions_search_vector ON revisions USING gin (search_vector);

ALTER TABLE revisions ADD CONSTRAINT fk_revisions_cover_media_id_media FOREIGN KEY(cover_media_id) REFERENCES media (id);

UPDATE alembic_version SET version_num='566a4477aa07' WHERE alembic_version.version_num = '0643f39597ed';

COMMIT;
