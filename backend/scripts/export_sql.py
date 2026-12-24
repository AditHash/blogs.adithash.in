"""Write each Alembic migration as plain SQL in backend/sql/.

Run from backend/ after adding a migration:

    uv run python -m scripts.export_sql

The SQL files are generated, so change the migration instead of editing them.
"""

from io import StringIO

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory

from app.config import BACKEND_DIR

SQL_DIR = BACKEND_DIR / "sql"


def render(direction, versions: str) -> str:
    output = StringIO()
    config = Config(BACKEND_DIR / "alembic.ini", output_buffer=output)
    # Only selects the SQL dialect. Nothing connects to a database here.
    config.attributes["database_url"] = "postgresql+psycopg://"
    direction(config, versions, sql=True)
    return output.getvalue().strip() + "\n"


def export() -> dict[str, str]:
    """Return the expected SQL files as {filename: contents}."""
    migrations = ScriptDirectory.from_config(Config(BACKEND_DIR / "alembic.ini"))
    files = {}
    for number, migration in enumerate(reversed(list(migrations.walk_revisions())), start=1):
        previous = migration.down_revision or "base"
        name = f"{number:04d}_{migration.revision}"
        files[f"{name}_up.sql"] = render(command.upgrade, f"{previous}:{migration.revision}")
        files[f"{name}_down.sql"] = render(command.downgrade, f"{migration.revision}:{previous}")
    return files


if __name__ == "__main__":
    SQL_DIR.mkdir(exist_ok=True)
    for name, sql in export().items():
        (SQL_DIR / name).write_text(sql, encoding="utf-8", newline="\n")
        print(f"sql/{name}")
