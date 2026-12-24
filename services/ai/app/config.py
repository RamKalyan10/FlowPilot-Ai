import os
from pathlib import Path
from dotenv import load_dotenv
from pydantic_settings import BaseSettings

load_dotenv(Path(__file__).resolve().parents[3] / ".env")


class Settings(BaseSettings):
    environment: str = os.getenv("ENVIRONMENT", "development")
    ai_service_port: int = int(os.getenv("AI_SERVICE_PORT", "8000"))
    internal_service_token: str = os.getenv("INTERNAL_SERVICE_TOKEN", "")
    mongodb_uri: str = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017")
    mongodb_database: str = os.getenv("MONGODB_DATABASE", "flowpilot")
    llm_provider: str = os.getenv("LLM_PROVIDER", "openai")
    llm_model: str = os.getenv("LLM_MODEL", "gpt-4o-mini")
    llm_api_key: str = os.getenv("LLM_API_KEY", "")
    llm_base_url: str = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    anthropic_api_key: str = os.getenv("ANTHROPIC_API_KEY", "")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    log_level: str = os.getenv("LOG_LEVEL", "INFO")


settings = Settings()
