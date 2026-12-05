from pydantic_settings import BaseSettings, SettingsConfigDict


class AuthConfig(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="JWT_", env_file=".env", extra="ignore")

    SECRET: str
    ALG: str = "HS256"
    EXP_MINUTES: int = 60


auth_settings = AuthConfig()


class GuestConfig(BaseSettings):
    """Guest mode: visitors chat without logging in, within daily quotas that
    cap LLM spend. Counters reset at 00:00 UTC."""

    model_config = SettingsConfigDict(env_prefix="GUEST_", env_file=".env", extra="ignore")

    SESSION_DAYS: int = 7
    DAILY_MESSAGE_LIMIT: int = 15
    GLOBAL_DAILY_MESSAGE_LIMIT: int = 200
    GLOBAL_DAILY_SESSION_LIMIT: int = 300


guest_settings = GuestConfig()
