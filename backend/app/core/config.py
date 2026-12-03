
# HAYLEYS CONSUMER - STOCKPULSE IMS
# Central application configuration.

import os
from pathlib import Path
from dotenv import load_dotenv

# Load backend/.env
BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env")


class Settings:

    PROJECT_NAME = "Hayleys Consumer Inventory Management System"
    VERSION = "1.0.0"

    API_V1_STR = "/api/v1"

    DATABASE_URL = os.getenv("DATABASE_URL", "")

    # Support the existing environment variable names
    # while allowing the newer JWT-prefixed names.
    JWT_SECRET_KEY = (
        os.getenv("JWT_SECRET_KEY")
        or os.getenv("SECRET_KEY")
    )

    JWT_ALGORITHM = (
        os.getenv("JWT_ALGORITHM")
        or os.getenv("ALGORITHM", "HS256")
    )

    ACCESS_TOKEN_EXPIRE_MINUTES = int(
        os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60")
    )


settings = Settings()

# Never silently use a default JWT signing key.
if not settings.JWT_SECRET_KEY:
    raise ValueError(
        "JWT_SECRET_KEY or SECRET_KEY must be configured "
        "in the backend .env file."
    )
