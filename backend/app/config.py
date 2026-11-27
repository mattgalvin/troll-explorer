"""Settings, read from environment variables and the repository's .env file."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    database_url: str = f"sqlite:///{REPO_ROOT / 'data' / 'troll-explorer.db'}"
    log_level: str = "INFO"
    map_tile_url: str = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    map_attribution: str = "© OpenStreetMap contributors"

    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    google_redirect_uri: str = "https://localhost:8443/auth/google/callback"
    owner_email: str = ""  # the only Google account allowed to sign in
    session_days: int = Field(default=30, ge=1, le=365)
    sign_in_attempts_per_minute: int = Field(default=20, ge=1)

    @property
    def sign_in_configured(self) -> bool:
        secret = self.google_client_secret.get_secret_value()
        return bool(self.google_client_id and secret and self.owner_email.strip())

    def is_owner(self, email: str) -> bool:
        owner = self.owner_email.strip().casefold()
        return bool(owner) and email.strip().casefold() == owner


@lru_cache
def get_settings() -> Settings:
    return Settings()
