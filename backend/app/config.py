from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Settings from environment variables, or backend/.env during local development."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        extra="ignore",
        # Validation errors would otherwise print the values, including passwords.
        hide_input_in_errors=True,
    )

    database_url: SecretStr
    # Migrations need a direct connection. Neon's DATABASE_URL goes through a pooler.
    database_url_unpooled: SecretStr | None = None


class AuthSettings(BaseSettings):
    """Kept apart so public pages work even when sign-in is not configured."""

    model_config = Settings.model_config

    # The address in the browser, with no trailing slash: https://blogs.adithash.in
    public_url: str
    github_client_id: str
    github_client_secret: SecretStr
    # The only GitHub account allowed in.
    owner_github_id: int

    @property
    def github_callback_url(self) -> str:
        return f"{self.public_url}/api/v1/auth/github/callback"


@lru_cache
def get_settings() -> Settings:
    return Settings()


@lru_cache
def get_auth_settings() -> AuthSettings:
    return AuthSettings()
