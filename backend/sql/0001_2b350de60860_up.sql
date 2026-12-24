BEGIN;

CREATE TABLE alembic_version (
    version_num VARCHAR(32) NOT NULL, 
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);

-- Running upgrade  -> 2b350de60860

CREATE TABLE authors (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    github_id BIGINT NOT NULL, 
    display_name TEXT NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_authors PRIMARY KEY (id), 
    CONSTRAINT uq_authors_github_id UNIQUE (github_id)
);

CREATE TABLE posts (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    author_id UUID NOT NULL, 
    slug TEXT NOT NULL, 
    live_revision_id UUID, 
    first_published_at TIMESTAMP WITH TIME ZONE, 
    archived_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_posts PRIMARY KEY (id), 
    CONSTRAINT ck_posts_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), 
    CONSTRAINT ck_posts_archived_is_not_live CHECK (live_revision_id IS NULL OR archived_at IS NULL), 
    CONSTRAINT ck_posts_live_has_publication_date CHECK (live_revision_id IS NULL OR first_published_at IS NOT NULL), 
    CONSTRAINT fk_posts_author_id_authors FOREIGN KEY(author_id) REFERENCES authors (id), 
    CONSTRAINT uq_posts_slug UNIQUE (slug)
);

CREATE INDEX ix_posts_author_id ON posts (author_id);

CREATE INDEX ix_posts_live_by_date ON posts (first_published_at, id) WHERE live_revision_id IS NOT NULL;

CREATE TABLE revisions (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    post_id UUID NOT NULL, 
    number INTEGER NOT NULL, 
    title TEXT NOT NULL, 
    description TEXT NOT NULL, 
    body_markdown TEXT NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_revisions PRIMARY KEY (id), 
    CONSTRAINT ck_revisions_number_positive CHECK (number > 0), 
    CONSTRAINT fk_revisions_post_id_posts FOREIGN KEY(post_id) REFERENCES posts (id), 
    CONSTRAINT uq_revisions_id_post_id UNIQUE (id, post_id), 
    CONSTRAINT uq_revisions_post_id_number UNIQUE (post_id, number)
);

ALTER TABLE posts ADD CONSTRAINT fk_posts_live_revision FOREIGN KEY(live_revision_id, id) REFERENCES revisions (id, post_id);

INSERT INTO alembic_version (version_num) VALUES ('2b350de60860') RETURNING alembic_version.version_num;

COMMIT;
