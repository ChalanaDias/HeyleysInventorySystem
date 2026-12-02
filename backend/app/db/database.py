
# HAYLEYS CONSUMER
# INVENTORY MANAGEMENT SYSTEM
# Database Connection and Session Management
# Database: Supabase PostgreSQL
# ORM: SQLAlchemy

import os
from pathlib import Path

from dotenv import load_dotenv

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

# Import the shared SQLAlchemy Base
from HeyleysInventorySystem.backend.app.models.base import Base


# 1. LOAD ENVIRONMENT VARIABLES

load_dotenv(Path(__file__).resolve().parents[2] / ".env")


# 2. DATABASE CONFIGURATION

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise ValueError(
        "DATABASE_URL is missing. "
        "Please configure it in your backend .env file."
    )


# 3. CREATE DATABASE ENGINE

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    connect_args={
        "sslmode": "require"
    }
)


# 4. CREATE DATABASE SESSION FACTORY

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)


# 5. DATABASE SESSION DEPENDENCY

def get_db():
    """
    Provides a database session to FastAPI endpoints.

    The session is automatically closed after
    the request has been completed.
    """

    db = SessionLocal()

    try:
        yield db

    finally:
        db.close()


# 6. DATABASE CONNECTION TEST

if __name__ == "__main__":

    try:

        with engine.connect() as connection:

            result = connection.execute(
                text("SELECT version();")
            )

            db_version = result.scalar()

            print("Successfully connected to Supabase PostgreSQL!")
            print(f"Database Version: {db_version}")

    except Exception as error:

        print("Database connection failed.")
        print(f"Error: {error}")
