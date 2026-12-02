from pydantic_settings import BaseSettings, SettingsConfigDict


class LangfuseConfig(BaseSettings):
    """Langfuse tracing credentials. Tracing is off unless both keys are set,
    so local runs and tests send nothing by default."""

    model_config = SettingsConfigDict(env_prefix="LANGFUSE_", env_file=".env", extra="ignore")

    PUBLIC_KEY: str | None = None
    SECRET_KEY: str | None = None
    BASE_URL: str = "https://cloud.langfuse.com"

    @property
    def tracing_enabled(self) -> bool:
        return bool(self.PUBLIC_KEY and self.SECRET_KEY)


langfuse_settings = LangfuseConfig()
