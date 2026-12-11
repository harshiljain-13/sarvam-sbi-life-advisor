from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All backend settings come from the environment (or backend/.env). Nothing here reaches a browser."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./dev.db"
    # Signs staff session tokens. Set a long random value in every deployed environment.
    session_secret: str = "dev-only-change-me"
    # Shared secret the chatbot's server routes send as X-Service-Key on customer API calls.
    chatbot_service_key: str = "dev-service-key"
    # Comma-separated browser origins allowed to call the staff API (the staff portal).
    cors_origins: str = "http://localhost:3001,http://localhost:3000"
    # mock: deterministic summaries and drafts. sarvam: call the uw-assistant Managed Agent.
    uw_assist_mode: str = "mock"
    sarvam_api_key: str = ""
    sarvam_api_base_url: str = "https://chat.sarvamclaw.sarvam.ai"
    sarvam_uw_agent_id: str = ""
    sla_hours: int = 24
    seed_on_start: bool = True

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
