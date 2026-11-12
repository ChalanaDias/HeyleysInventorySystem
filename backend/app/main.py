#HAYLEYS CONSUMER
#INVENTORY MANAGEMENT SYSTEM
#Main FastAPI Application
#Database: Supabase PostgreSQL
#ORM: SQLAlchemy


#1. IMPORT REQUIRED LIBRARIES


from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy.orm import Session
from sqlalchemy import text

# Import database connection and session
from HeyleysInventorySystem.backend.app.db.database import get_db, engine

# Import the shared SQLAlchemy Base
from HeyleysInventorySystem.backend.app.models.base import Base

# Import all model files
# This registers all model classes with SQLAlchemy
import HeyleysInventorySystem.backend.app.models as models


#2. CREATE DATABASE TABLES
# SQLAlchemy creates the tables defined in the models
# inside the connected Supabase PostgreSQL database.
# IMPORTANT:
# This creates missing tables only.
# It does not modify existing tables or update their columns.

try:
    Base.metadata.create_all(bind=engine)

    print("Database tables checked successfully.")

except Exception as error:
    print("Database table creation failed.")
    print(f"Error: {error}")


#3. CREATE FASTAPI APPLICATION


app = FastAPI(
    title="Hayleys Consumer Inventory Management System",
    description="Backend API for the Hayleys Consumer Inventory Management System",
    version="1.0.0"
)


#4. CONFIGURE CORS
# Allows the React frontend to communicate with FastAPI.
# For production, replace "*" with your frontend URL.

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


#5. ROOT ENDPOINT

@app.get("/")
def root():

    return {
        "message": "Hayleys Consumer Inventory Management System API is running",
        "status": "success"
    }


#6. DATABASE HEALTH CHECK


@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):

    try:

        # Check the PostgreSQL database connection
        result = db.execute(
            text("SELECT current_database(), current_timestamp")
        )

        database_info = result.fetchone()

        return {
            "status": "success",
            "message": "Supabase PostgreSQL connection is successful",
            "database": database_info[0],
            "server_time": str(database_info[1])
        }

    except Exception as error:

        return {
            "status": "error",
            "message": "Database connection failed",
            "details": str(error)
        }
