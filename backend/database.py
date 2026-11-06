# backend/database.py
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase

# Load environment variables from .env file
load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise ValueError("DATABASE_URL is not set in the .env file!")

# Create the SQLAlchemy 2.0 engine with SSL required for Supabase
engine = create_engine(
    DATABASE_URL,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,  # Checks connection health before running queries
    connect_args={"sslmode": "require"}  # Supabase requires SSL connection
)

# Create a session factory for database transactions
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class for all SQLAlchemy 2.0 ORM models
class Base(DeclarativeBase):
    pass

# Dependency function to provide a DB session to FastAPI endpoints
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Run this file directly (python database.py) to test the connection
if __name__ == "__main__":
    try:
        with engine.connect() as connection:
            result = connection.execute(text("SELECT version();"))
            db_version = result.fetchone()[0]
            print("Successfully connected to Supabase PostgreSQL!")
            print(f"Database Version: {db_version}")
    except Exception as e:
        print("Failed to connect to the database.")
        print(f"Error details: {e}")