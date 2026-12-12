from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    """Configuration read from environment variables (see .env.example)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    app_version: str = "dev"  # injected at build time (commit SHA)
    base_url: str = "http://localhost:8000"
    log_level: str = "INFO"
    code_length: int = 7

    # Fault injection for alerting demos and incident drills, off by default.
    # Applies to application routes only (not /health, /ready, /metrics).
    fault_error_ratio: float = 0.0  # share of requests answered with HTTP 500
    fault_delay_max_seconds: float = 0.0  # random extra latency, 0 to this value

    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "urlshortener"
    postgres_user: str = "urlshortener"
    postgres_password: str = ""

    # Overrides the POSTGRES_* settings when set (used by the unit tests).
    database_url: str | None = None

    @property
    def sqlalchemy_url(self) -> str | URL:
        if self.database_url:
            return self.database_url
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
