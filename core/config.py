"""Application settings loaded from environment variables and .env."""

from functools import lru_cache
import logging
from pathlib import Path
import secrets
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parent.parent
logger = logging.getLogger(__name__)
_EPHEMERAL_JWT_SECRET: str | None = None


def _get_ephemeral_jwt_secret() -> str:
    """Generate and cache a process-local JWT secret when JWT_SECRET is unset."""
    global _EPHEMERAL_JWT_SECRET
    if _EPHEMERAL_JWT_SECRET is None:
        _EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(32)
        logger.warning(
            "JWT_SECRET is not set; using an ephemeral runtime secret for local sessions.",
        )
    return _EPHEMERAL_JWT_SECRET


class Settings(BaseSettings):
    """Typed application settings for the Woicely backend."""

    api_host: str = "127.0.0.1"
    api_port: int = 8000
    cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5173,http://127.0.0.1:5173"
    )
    database_url: str = "sqlite:///./woicely.db"
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.6-flash"
    gemini_fallback_model: str = "gemini-3.8-flash"

    model_config = SettingsConfigDict(
        env_file=ROOT_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        """Return parsed list of allowed CORS origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def effective_jwt_secret(self) -> str:
        """Return configured JWT secret or an ephemeral fallback when unset."""
        secret = self.jwt_secret.strip()
        return secret if secret else _get_ephemeral_jwt_secret()


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
