from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class OpenRouterConfig(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="OPENROUTER_", env_file=".env", extra="ignore")

    API_KEY: str
    BASE_URL: str = "https://openrouter.ai/api/v1"
    MODELS: list[str] = ["anthropic/claude-haiku-5.5"]
    REASONING_EFFORT: Literal["low", "medium", "high"] = "medium"
    APP_URL: str = "http://localhost:3000"
    APP_NAME: str = "World Cup AI Scout"


openrouter_settings = OpenRouterConfig()
