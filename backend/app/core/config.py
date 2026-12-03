# HAYLEYS CONSUMER - STOCKPULSE IMS
# Central application configuration and environment variable loader.

import os
from pathlib import Path
from dotenv import load_dotenv

# Resolve backend directory and load backend/.env first, then fallback to default .env
BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env")
load_dotenv()


class Settings:
    """Application-wide settings loaded from environment variables."""

    PROJECT_NAME: str = "Hayleys Consumer Inventory Management System"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Database connection string (e.g., PostgreSQL / Supabase or MySQL)
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")

    # JWT signing key — supports either JWT_SECRET_KEY or legacy SECRET_KEY
    JWT_SECRET_KEY: str = (
        os.getenv("JWT_SECRET_KEY")
        or os.getenv("SECRET_KEY", "")
    )

    # JWT hashing algorithm — defaults to HS256 if not specified
    JWT_ALGORITHM: str = (
        os.getenv("JWT_ALGORITHM")
        or os.getenv("ALGORITHM", "HS256")
    )

    # Token lifetime in minutes (default: 480 minutes = 8 hours)
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(
        os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480")
    )


# Instantiate settings once for reuse across the backend
settings = Settings()

# Fail fast at startup if no signing key is configured
if not settings.JWT_SECRET_KEY:
    raise ValueError(
        "JWT_SECRET_KEY or SECRET_KEY must be configured in the backend .env file."
    )