# backend/database.py
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from models.base import Base

# Read configuration from the backend's .env file into environment variables.
load_dotenv()

# The database URL contains the connection details for PostgreSQL.
DATABASE_URL = os.getenv("DATABASE_URL")

# Stop during startup rather than running with a missing database configuration.
if not DATABASE_URL:
    raise ValueError("DATABASE_URL is not set in the .env file!")

# The engine manages connections to PostgreSQL. Supabase requires SSL, and
# pool_pre_ping checks pooled connections before they are handed to the app.
engine = create_engine(
    DATABASE_URL,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,  # Checks connection health before running queries
    connect_args={"sslmode": "require"}  # Supabase requires SSL connection
)

# Create a reusable factory for database sessions. Each session can be used
# to run queries and changes within a request or other unit of work.
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# ORM model classes inherit from Base so SQLAlchemy can track their tables.
class Base(DeclarativeBase):
    pass

# FastAPI uses this dependency to provide one session to an endpoint.
def get_db():
    db = SessionLocal()
    try:
        # Yield pauses this function while the endpoint uses the session.
        yield db
    finally:
        # Always release the session, including when the endpoint raises an error.
        db.close()

# Running this file directly performs a simple database connectivity check.
if __name__ == "__main__":
    try:
        with engine.connect() as connection:
            # Query the server version to confirm that the connection works.
            result = connection.execute(text("SELECT version();"))
            db_version = result.fetchone()[0]
            print("Successfully connected to Supabase PostgreSQL!")
            print(f"Database Version: {db_version}")
    except Exception as e:
        print("Failed to connect to the database.")
        print(f"Error details: {e}")