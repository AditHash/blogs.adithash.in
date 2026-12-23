import logging
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from dotenv import load_dotenv
from pydantic import Field, SecretStr, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.errors import ApiError

BACKEND_DIR = Path(__file__).resolve().parent.parent
logger = logging.getLogger("app.config")

# Values that are already set win, so hosting settings and tests are never overridden.
load_dotenv(BACKEND_DIR / ".env")

LongSecret = Annotated[SecretStr, Field(min_length=32)]


class Settings(BaseSettings):
    """Settings from environment variables, checked when they are first used."""

    model_config = SettingsConfigDict(
        extra="ignore",
        env_ignore_empty=True,
        # Validation errors would otherwise print the values, including passwords.
        hide_input_in_errors=True,
    )

    environment: Literal["development", "preview", "production"] = "production"
    database_url: SecretStr
    # Migrations need a direct connection. Neon's DATABASE_URL goes through a pooler.
    database_url_unpooled: SecretStr | None = None

    # Without a token, images are kept in backend/.media during development only.
    blob_read_write_token: SecretStr | None = None
    max_upload_bytes: int = Field(default=5 * 1024 * 1024, gt=0, le=20 * 1024 * 1024)


class AuthSettings(BaseSettings):
    """Kept apart so public pages work even when sign-in is not configured."""

    model_config = Settings.model_config

    # The address in the browser, with no trailing slash: https://blogs.adithash.in
    public_url: str = Field(pattern=r"^https?://[^/\s]+$")
    github_client_id: str
    github_client_secret: SecretStr
    # The only GitHub account allowed in.
    owner_github_id: int

    # Shared with the website, so only this API can ask it to refresh pages.
    revalidate_secret: LongSecret | None = None
    # Sent by Vercel Cron to the maintenance endpoint.
    cron_secret: LongSecret | None = None

    @property
    def github_callback_url(self) -> str:
        return f"{self.public_url}/api/v1/auth/github/callback"


@lru_cache
def get_settings() -> Settings:
    return Settings()


@lru_cache
def get_auth_settings() -> AuthSettings:
    try:
        return AuthSettings()
    except ValidationError as error:
        names = ", ".join(str(item["loc"][0]).upper() for item in error.errors())
        logger.error("missing or invalid settings: %s", names)
        raise ApiError(503, "not_configured", "Sign-in is not configured") from None
