from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Settings from environment variables, or backend/.env during local development."""

    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: SecretStr
    # Migrations need a direct connection. Neon's DATABASE_URL goes through a pooler.
    database_url_unpooled: SecretStr | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
