from scripts.export_sql import SQL_DIR, export


def test_sql_files_match_migrations():
    # roles.sql is written by hand. Migrations start with a number.
    saved = {
        path.name: path.read_text(encoding="utf-8") for path in SQL_DIR.glob("[0-9]*.sql")
    }

    assert saved == export(), "Run: uv run python -m scripts.export_sql"
