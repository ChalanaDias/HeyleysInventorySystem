# backend/main.py
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db

app = FastAPI(title="Hayleys StockPulse IMS API")

# Allow requests from the React Vite frontend (http://localhost:5173)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def root():
    return {"message": "Hayleys StockPulse IMS Backend is running!"}

# Endpoint to test if FastAPI is connected to Supabase PostgreSQL
@app.get("/api/health")
def check_db_health(db: Session = Depends(get_db)):
    try:
        result = db.execute(text("SELECT current_database(), current_timestamp;"))
        row = result.fetchone()
        return {
            "status": "Connected",
            "database": row[0],
            "server_time": str(row[1])
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database connection error: {str(e)}")