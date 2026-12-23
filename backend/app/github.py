from dataclasses import dataclass
from typing import Annotated

import httpx2
from authlib.integrations.httpx_client import OAuth2Client
from fastapi import Depends

from app.config import AuthSettings, get_auth_settings

AUTHORIZE_URL = "https://github.com/login/oauth/authorize"
TOKEN_URL = "https://github.com/login/oauth/access_token"
USER_URL = "https://api.github.com/user"


@dataclass(frozen=True)
class GitHubUser:
    id: int
    name: str


class GitHub:
    def __init__(self, settings: AuthSettings, transport: httpx2.BaseTransport | None = None):
        self._settings = settings
        self._transport = transport  # Tests replace the network here.

    def _client(self) -> OAuth2Client:
        return OAuth2Client(
            client_id=self._settings.github_client_id,
            client_secret=self._settings.github_client_secret.get_secret_value(),
            redirect_uri=self._settings.github_callback_url,
            token_endpoint_auth_method="client_secret_post",
            code_challenge_method="S256",
            timeout=10,
            transport=self._transport,
        )

    def authorization_url(self, state: str, code_verifier: str) -> str:
        # No scope is requested, so GitHub shares public profile data only.
        with self._client() as client:
            url, _ = client.create_authorization_url(
                AUTHORIZE_URL, state=state, code_verifier=code_verifier
            )
        return url

    def fetch_user(self, code: str, code_verifier: str) -> GitHubUser:
        """Swap the one-time code for the user's identity. The access token is not kept."""
        with self._client() as client:
            client.fetch_token(TOKEN_URL, code=code, code_verifier=code_verifier)
            response = client.get(USER_URL)
            response.raise_for_status()
            profile = response.json()
        return GitHubUser(id=profile["id"], name=profile.get("name") or profile["login"])


def get_github(settings: Annotated[AuthSettings, Depends(get_auth_settings)]) -> GitHub:
    return GitHub(settings)
