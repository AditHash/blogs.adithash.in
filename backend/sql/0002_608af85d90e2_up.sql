BEGIN;

-- Running upgrade 2b350de60860 -> 608af85d90e2

CREATE TABLE audit_logs (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    event TEXT NOT NULL, 
    actor_github_id BIGINT NOT NULL, 
    target_id UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_audit_logs PRIMARY KEY (id)
);

CREATE INDEX ix_audit_logs_created_at ON audit_logs (created_at);

CREATE TABLE login_attempts (
    state_hash TEXT NOT NULL, 
    code_verifier TEXT NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_login_attempts PRIMARY KEY (state_hash)
);

CREATE INDEX ix_login_attempts_expires_at ON login_attempts (expires_at);

CREATE TABLE sessions (
    id UUID DEFAULT gen_random_uuid() NOT NULL, 
    author_id UUID NOT NULL, 
    token_hash TEXT NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    revoked_at TIMESTAMP WITH TIME ZONE, 
    CONSTRAINT pk_sessions PRIMARY KEY (id), 
    CONSTRAINT fk_sessions_author_id_authors FOREIGN KEY(author_id) REFERENCES authors (id), 
    CONSTRAINT uq_sessions_token_hash UNIQUE (token_hash)
);

CREATE INDEX ix_sessions_author_id ON sessions (author_id);

UPDATE alembic_version SET version_num='608af85d90e2' WHERE alembic_version.version_num = '2b350de60860';

COMMIT;
