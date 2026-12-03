"""FastAPI application for the Hayleys Consumer Inventory Management System."""

import os
import re
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

# Import v1 router (includes auth, procurement, inventory, and forecast endpoints)
from HeyleysInventorySystem.backend.app.api.v1.api import api_router
from HeyleysInventorySystem.backend.app.db.database import engine, get_db
from HeyleysInventorySystem.backend.app.models.base import Base
from HeyleysInventorySystem.backend.app.models.security import Role, User
import HeyleysInventorySystem.backend.app.models  # Register all ORM models on Base.metadata before table creation.


# Create missing tables on startup; log an error if the database is unreachable.
try:
    Base.metadata.create_all(bind=engine)
    print("Database tables checked successfully.")
except Exception as error:
    print("Database table creation failed.")
    print(f"Error: {error}")


# Initialize the FastAPI application instance.
app = FastAPI(
    title="Hayleys Consumer Inventory Management System",
    description="Backend API for the Hayleys Consumer Inventory Management System",
    version="1.0.0",
)

# Allow requests from the local Vite frontend dev server.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount all versioned API routes under /api/v1
app.include_router(api_router, prefix="/api/v1")


# Request / Response Schemas

class LoginRequest(BaseModel):
    email: str
    password: str


class RegisterRequest(BaseModel):
    full_name: str
    email: str
    password: str
    confirm_password: str
    role_name: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    full_name: str
    email: str
    role: str


# Validation Helpers

def validate_password_strength(password: str) -> str | None:
    """Require a minimum length and a mix of character types."""
    if len(password) < 8:
        return "Password must contain at least 8 characters."
    if not re.search(r"[a-z]", password):
        return "Password must contain at least one lowercase letter."
    if not re.search(r"[A-Z]", password):
        return "Password must contain at least one uppercase letter."
    if not re.search(r"[0-9]", password):
        return "Password must contain at least one number."
    # Match any non-alphanumeric, non-whitespace character as a symbol.
    if not re.search(r"[^A-Za-z0-9\s]", password):
        return "Password must contain at least one symbol."
    # bcrypt truncates or rejects inputs longer than 72 UTF-8 bytes.
    if len(password.encode("utf-8")) > 72:
        return "Password must be no more than 72 bytes."
    return None


# Authentication Endpoints

@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register_account(request: RegisterRequest, db: Session = Depends(get_db)):
    """Register a new user account in an inactive state pending admin approval."""
    # Validate password complexity before checking passwords or database state.
    password_error = validate_password_strength(request.password)
    if password_error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=password_error,
        )

    # Ensure both password fields match.
    if request.password != request.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Passwords do not match.",
        )

    # Normalize email casing/whitespace to prevent duplicate accounts.
    normalized_email = request.email.strip().lower()
    if db.query(User).filter(User.email == normalized_email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account already exists with this email.",
        )

    # Confirm the requested role exists in the roles table.
    role = db.query(Role).filter(Role.role_name == request.role_name).first()
    if not role:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The selected role is invalid.",
        )

    # Store a one-way password hash, never the original password.
    password_hash = bcrypt.hashpw(
        request.password.encode("utf-8"),
        bcrypt.gensalt(),
    ).decode("utf-8")

    # New accounts stay inactive until an administrator approves them.
    user = User(
        role_id=role.role_id,
        full_name=request.full_name.strip(),
        email=normalized_email,
        password_hash=password_hash,
        is_active=False,
    )
    db.add(user)

    try:
        db.commit()
    except IntegrityError:
        # Roll back if a concurrent request inserted the same email first.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account already exists with this email.",
        )

    db.refresh(user)
    return {
        "message": (
            "Registration submitted. An administrator must activate "
            "your account before you can sign in."
        ),
        "user_id": user.user_id,
        "email": user.email,
    }


@app.post("/api/auth/login", response_model=LoginResponse)
def login(credentials: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate an active user and issue a signed JWT access token."""
    normalized_email = credentials.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()

    # Reject unknown users and accounts that have not been activated yet.
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    # bcrypt verifies the submitted password against the stored hash.
    # It does not decrypt the stored hash.
    try:
        password_matches = bcrypt.checkpw(
            credentials.password.encode("utf-8"),
            user.password_hash.encode("utf-8"),
        )
    except (ValueError, AttributeError):
        password_matches = False

    if not password_matches:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    # Support both JWT_* and legacy SECRET_KEY / ALGORITHM environment names.
    secret_key = os.getenv("JWT_SECRET_KEY") or os.getenv("SECRET_KEY")
    if not secret_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server authentication configuration is missing.",
        )

    try:
        expire_minutes = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server token expiration configuration is invalid.",
        )

    # Look up the user's role name to include in the login response.
    role = db.query(Role).filter(Role.role_id == user.role_id).first()

    # Build and sign the JWT access token with subject, email, and expiration.
    token = jwt.encode(
        {
            "sub": str(user.user_id),
            "email": user.email,
            "exp": datetime.now(timezone.utc)
            + timedelta(minutes=expire_minutes),
        },
        secret_key,
        algorithm=os.getenv("JWT_ALGORITHM") or os.getenv("ALGORITHM", "HS256"),
    )

    return LoginResponse(
        access_token=token,
        user_id=user.user_id,
        full_name=user.full_name,
        email=user.email,
        role=role.role_name if role else "User",
    )


# General & Health Endpoints

@app.get("/")
def root():
    """Return a basic status message confirming the API is running."""
    return {
        "message": "Hayleys Consumer Inventory Management System API is running",
        "status": "success",
    }


@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    """Verify database connectivity and return the current database name and server time."""
    # Run a lightweight query against PostgreSQL to confirm the connection works.
    result = db.execute(text("SELECT current_database(), current_timestamp"))
    database_info = result.fetchone()

    return {
        "status": "success",
        "message": "Supabase PostgreSQL connection is successful",
        "database": database_info[0],
        "server_time": str(database_info[1]),
    }