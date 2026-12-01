"""Settings, read from environment variables and the repository's .env file."""

from functools import lru_cache
from pathlib import Path

from cryptography.fernet import Fernet
from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env", extra="ignore", hide_input_in_errors=True
    )

    database_url: str = f"sqlite:///{REPO_ROOT / 'data' / 'troll-explorer.db'}"
    log_level: str = "INFO"
    # The interactive API page runs scripts from a public CDN, as this application's own
    api_docs: bool = False
    map_tile_url: str = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    map_attribution: str = "© OpenStreetMap contributors"

    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    google_redirect_uri: str = "https://localhost:8443/auth/google/callback"
    owner_email: str = ""  # the only Google account allowed to sign in
    session_days: int = Field(default=30, ge=1, le=365)
    sign_in_attempts_per_minute: int = Field(default=20, ge=1)
    # Per visitor, for signed-out pages
    public_requests_per_minute: int = Field(default=240, ge=1)
    public_images_per_minute: int = Field(default=600, ge=1)

    adobe_client_id: str = ""
    adobe_client_secret: SecretStr = SecretStr("")
    adobe_redirect_uri: str = "https://localhost:8443/callback"
    token_encryption_key: SecretStr = SecretStr("")
    lightroom_troll_folder: str = "Thomas Dambo Trolls"
    ca_bundle: Path | None = None  # extra certificate authorities for outbound calls

    @field_validator("token_encryption_key")
    @classmethod
    def usable_key(cls, value: SecretStr) -> SecretStr:
        if key := value.get_secret_value():
            try:
                Fernet(key)
            except ValueError:
                # The message must not repeat the value
                raise ValueError("TOKEN_ENCRYPTION_KEY is not a valid key") from None
        return value

    @property
    def lightroom_configured(self) -> bool:
        return bool(
            self.adobe_client_id
            and self.adobe_client_secret.get_secret_value()
            and self.token_encryption_key.get_secret_value()
        )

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
