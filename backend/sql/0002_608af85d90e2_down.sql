BEGIN;

-- Running downgrade 608af85d90e2 -> 2b350de60860

DROP INDEX ix_sessions_author_id;

DROP TABLE sessions;

DROP INDEX ix_login_attempts_expires_at;

DROP TABLE login_attempts;

DROP INDEX ix_audit_logs_created_at;

DROP TABLE audit_logs;

UPDATE alembic_version SET version_num='2b350de60860' WHERE alembic_version.version_num = '608af85d90e2';

COMMIT;
