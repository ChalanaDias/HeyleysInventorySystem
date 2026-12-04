# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/core/security.py
# Purpose: Password hashing, JWT token management, and RBAC dependencies.

from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.core.config import settings
from HeyleysInventorySystem.backend.app.db.data_base import get_db
from HeyleysInventorySystem.backend.app.models.security import (
    User,
    Role,
    Permission,
    RolePermission,
)

security_scheme = HTTPBearer()


# 1. PASSWORD HASHING OPERATIONS
def get_password_hash(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    pwd_bytes = password.encode("utf-8")
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(pwd_bytes, salt)
    return hashed.decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except ValueError:
        return False


# 2. JWT TOKEN OPERATIONS
def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    """Create a signed JWT access token."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta
        or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(
        to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )


# 3. CURRENT USER & RBAC VALIDATION DEPENDENCY
def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security_scheme),
    db: Session = Depends(get_db),
) -> dict:
    """
    Validate JWT bearer token, ensure user and role are active,
    and load assigned role permissions from the database.
    """
    token = credentials.credentials
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        user_id: int | None = payload.get("sub")
        if user_id is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token payload.",
            )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials.",
        )

    # Fetch user and role
    user = db.query(User).filter(User.user_id == int(user_id)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated.",
        )

    role = db.query(Role).filter(Role.role_id == user.role_id).first()
    if not role or not role.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Assigned role is inactive or invalid.",
        )

    # Fetch permission keys assigned to this role
    permissions_query = (
        db.query(Permission.permission_key)
        .join(
            RolePermission,
            RolePermission.permission_id == Permission.permission_id,
        )
        .filter(RolePermission.role_id == role.role_id)
        .all()
    )
    permission_keys = [row[0] for row in permissions_query]

    return {
        "user_id": user.user_id,
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "is_active": user.is_active,
        "role_id": role.role_id,
        "role_name": role.role_name,
        "permissions": permission_keys,
    }


# 4. ROLE-BASED ACCESS CONTROL ENFORCEMENT
def require_roles(*allowed_roles: str):
    """Restrict endpoint access to specific role names (System Admin always allowed)."""
    def role_checker(current_user: dict = Depends(get_current_user)) -> dict:
        if (
            current_user["role_name"] != "System Admin"
            and current_user["role_name"] not in allowed_roles
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {', '.join(allowed_roles)}",
            )
        return current_user

    return role_checker


def require_permission(required_permission: str):
    """Restrict endpoint access to roles possessing a specific permission_key."""
    def permission_checker(current_user: dict = Depends(get_current_user)) -> dict:
        if (
            current_user["role_name"] != "System Admin"
            and required_permission not in current_user["permissions"]
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied. Missing '{required_permission}' privilege.",
            )
        return current_user

    return permission_checker


def require_any_permission(*allowed_permissions: str):
    """Restrict endpoint access to roles possessing at least one listed permission_key."""
    allowed_set = set(allowed_permissions)

    def permission_checker(current_user: dict = Depends(get_current_user)) -> dict:
        if (
            current_user["role_name"] != "System Admin"
            and not allowed_set.intersection(current_user.get("permissions", []))
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Permission denied. Insufficient role privileges.",
            )
        return current_user

    return permission_checker