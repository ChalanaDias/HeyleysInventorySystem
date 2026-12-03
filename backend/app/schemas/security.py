# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/schemas/security.py
# Purpose: Pydantic v2 schemas for Authentication, Registration, Users, Roles, Audit Logs, and Notifications.

from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field


# 1. AUTHENTICATION & REGISTRATION SCHEMAS
class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role_name: str | None = Field(default="Inventory Controller", max_length=50)
    phone: str | None = Field(default=None, max_length=30)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    message: str
    expires_in_minutes: int = 30


class UserProfileResponse(BaseModel):
    user_id: int
    full_name: str
    email: EmailStr
    phone: str | None = None
    is_active: bool
    role_id: int
    role_name: str
    permissions: list[str] = []


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfileResponse


# 2. USER MANAGEMENT SCHEMAS
class UserCreate(BaseModel):
    role_id: int = Field(gt=0)
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=30)
    is_active: bool = True


class UserUpdate(BaseModel):
    role_id: int | None = Field(default=None, gt=0)
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    password: str | None = Field(default=None, min_length=8, max_length=128)


class UserStatusUpdate(BaseModel):
    is_active: bool


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    role_id: int
    role_name: str | None = None
    full_name: str
    email: EmailStr
    phone: str | None = None
    is_active: bool


# 3. ROLE & PERMISSION SCHEMAS
class RoleCreate(BaseModel):
    role_name: str = Field(min_length=2, max_length=50)
    description: str | None = None
    is_active: bool = True


class RoleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    role_id: int
    role_name: str
    description: str | None = None
    is_active: bool
    created_at: datetime
    permissions: list[str] = []


class PermissionCreate(BaseModel):
    permission_key: str = Field(min_length=2, max_length=100)
    description: str | None = None


class PermissionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    permission_id: int
    permission_key: str
    description: str | None = None


class RolePermissionAssignRequest(BaseModel):
    permission_keys: list[str]


# 4. AUDIT LOGS & NOTIFICATIONS SCHEMAS
class AuditLogResponse(BaseModel):
    audit_id: int
    user_id: int | None = None
    user_name: str
    user_email: str | None = None
    action: str
    entity_name: str
    entity_id: int | None = None
    created_at: datetime


class NotificationItemResponse(BaseModel):
    notification_id: int
    title: str
    message: str
    is_read: bool
    category: str = "system"  # "system" | "alert"
    link: str | None = None
    created_at: datetime


class NotificationsListResponse(BaseModel):
    unread_count: int
    items: list[NotificationItemResponse] = []