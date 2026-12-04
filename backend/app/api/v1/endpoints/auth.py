# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/api/v1/endpoints/auth.py
# Purpose: Authentication, Self-Registration, Password Reset, User/Role RBAC, Audit Logs, and Notifications.

import csv
import hashlib
import io
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.data_base import get_db
from HeyleysInventorySystem.backend.app.models.security import (
    User,
    Role,
    Permission,
    RolePermission,
    AuditLog,
    Notification,
    PasswordResetToken,
)
from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance,
    ReorderAlert,
)
from HeyleysInventorySystem.backend.app.models.product import Product
from HeyleysInventorySystem.backend.app.schemas.security import (
    LoginRequest,
    RegisterRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    TokenResponse,
    UserProfileResponse,
    UserCreate,
    UserUpdate,
    UserStatusUpdate,
    UserResponse,
    RoleCreate,
    RoleResponse,
    PermissionResponse,
    RolePermissionAssignRequest,
    AuditLogResponse,
    NotificationItemResponse,
    NotificationsListResponse,
)
from HeyleysInventorySystem.backend.app.core.rate_limit import rate_limit
from HeyleysInventorySystem.backend.app.core.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    get_current_user,
    require_permission,
    require_roles,
)

router = APIRouter()


def log_audit_action(
    db: Session,
    user_id: int | None,
    action: str,
    entity_name: str,
    entity_id: int | None = None,
):
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            entity_name=entity_name,
            entity_id=entity_id,
        )
    )


def _get_role_permissions(db: Session, role_id: int) -> list[str]:
    perms = (
        db.query(Permission.permission_key)
        .join(
            RolePermission,
            RolePermission.permission_id == Permission.permission_id,
        )
        .filter(RolePermission.role_id == role_id)
        .all()
    )
    return [p[0] for p in perms]


# ---------------------------------------------------------
# 1. AUTHENTICATION, REGISTRATION & PASSWORD RESET
# ---------------------------------------------------------

@router.post(
    "/auth/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit(max_requests=10, window_seconds=300, scope="login"))],
    tags=["Authentication"],
)
def login_user(credentials: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate user with email & password and return a JWT bearer token."""
    user = db.query(User).filter(User.email == credentials.email.strip().lower()).first()

    if not user or not verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your user account has been deactivated. Contact the administrator.",
        )

    role = db.query(Role).filter(Role.role_id == user.role_id).first()
    if not role or not role.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your assigned security role is currently inactive.",
        )

    permission_list = _get_role_permissions(db, role.role_id)

    access_token = create_access_token(
        data={"sub": str(user.user_id), "email": user.email, "role": role.role_name}
    )

    log_audit_action(db, user.user_id, "USER_LOGIN_SUCCESS", "users", user.user_id)
    db.commit()

    return TokenResponse(
        access_token=access_token,
        user=UserProfileResponse(
            user_id=user.user_id,
            full_name=user.full_name,
            email=user.email,
            phone=user.phone,
            is_active=user.is_active,
            role_id=role.role_id,
            role_name=role.role_name,
            permissions=permission_list,
        ),
    )


@router.post(
    "/auth/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(max_requests=5, window_seconds=900, scope="register"))],
    tags=["Authentication"],
)
def register_user(payload: RegisterRequest, db: Session = Depends(get_db)):
    """Self-service registration for operational roles (System Admin cannot be self-assigned)."""
    clean_email = payload.email.strip().lower()
    if db.query(User).filter(User.email == clean_email).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this corporate email already exists.",
        )

    requested_role = (payload.role_name or "Inventory Controller").strip()
    if requested_role.lower() == "system admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="System Admin accounts must be provisioned by an existing administrator.",
        )

    role = (
        db.query(Role)
        .filter(Role.role_name.ilike(requested_role), Role.is_active.is_(True))
        .first()
    )
    if not role:
        role = (
            db.query(Role)
            .filter(Role.role_name != "System Admin", Role.is_active.is_(True))
            .order_by(Role.role_id)
            .first()
        )
    if not role:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No active operational security roles are configured.",
        )

    new_user = User(
        role_id=role.role_id,
        full_name=payload.full_name.strip(),
        email=clean_email,
        password_hash=get_password_hash(payload.password),
        phone=payload.phone.strip() if payload.phone else None,
        is_active=True,
    )
    db.add(new_user)
    db.flush()

    db.add(
        Notification(
            user_id=new_user.user_id,
            title="Welcome to Hayleys StockPulse IMS",
            message=f"Your {role.role_name} workspace is active and synchronized with PostgreSQL.",
            is_read=False,
        )
    )
    log_audit_action(db, new_user.user_id, "USER_SELF_REGISTERED", "users", new_user.user_id)
    db.commit()
    db.refresh(new_user)

    permission_list = _get_role_permissions(db, role.role_id)
    access_token = create_access_token(
        data={"sub": str(new_user.user_id), "email": new_user.email, "role": role.role_name}
    )

    return TokenResponse(
        access_token=access_token,
        user=UserProfileResponse(
            user_id=new_user.user_id,
            full_name=new_user.full_name,
            email=new_user.email,
            phone=new_user.phone,
            is_active=new_user.is_active,
            role_id=role.role_id,
            role_name=role.role_name,
            permissions=permission_list,
        ),
    )


@router.post(
    "/auth/forgot-password",
    response_model=ForgotPasswordResponse,
    dependencies=[Depends(rate_limit(max_requests=5, window_seconds=900, scope="forgot_password"))],
    tags=["Authentication"],
)
def request_password_reset(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Generate a hashed password reset token record and log the request in AuditLog."""
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if user and user.is_active:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        db.add(
            PasswordResetToken(
                user_id=user.user_id,
                token_hash=token_hash,
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
            )
        )
        log_audit_action(db, user.user_id, "PASSWORD_RESET_REQUESTED", "users", user.user_id)
        db.commit()

    return ForgotPasswordResponse(
        message="If an active account exists for this email, a reset request has been logged for IT Admin verification.",
        expires_in_minutes=30,
    )


@router.get("/auth/me", response_model=UserProfileResponse, tags=["Authentication"])
def get_logged_in_user_profile(current_user: dict = Depends(get_current_user)):
    """Return currently authenticated user profile, role, and permissions."""
    return UserProfileResponse(**current_user)


# ---------------------------------------------------------
# 2. USER MANAGEMENT CRUD ENDPOINTS
# ---------------------------------------------------------

@router.get("/users", response_model=list[UserResponse], tags=["User Management"])
def list_users(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("user:view")),
):
    """List all system users with their role names."""
    users = db.query(User, Role.role_name).join(Role, User.role_id == Role.role_id).all()
    return [
        UserResponse(
            user_id=u.user_id,
            role_id=u.role_id,
            role_name=role_name,
            full_name=u.full_name,
            email=u.email,
            phone=u.phone,
            is_active=u.is_active,
        )
        for u, role_name in users
    ]


@router.post(
    "/users",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["User Management"],
)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("user:manage")),
):
    """Create a new user account with a hashed password."""
    clean_email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == clean_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email address already exists.",
        )

    role = db.query(Role).filter(Role.role_id == payload.role_id).first()
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Role ID {payload.role_id} does not exist.",
        )

    new_user = User(
        role_id=payload.role_id,
        full_name=payload.full_name.strip(),
        email=clean_email,
        password_hash=get_password_hash(payload.password),
        phone=payload.phone,
        is_active=payload.is_active,
    )
    db.add(new_user)
    db.flush()

    log_audit_action(db, current_user["user_id"], "USER_CREATED", "users", new_user.user_id)
    db.commit()
    db.refresh(new_user)

    return UserResponse(
        user_id=new_user.user_id,
        role_id=new_user.role_id,
        role_name=role.role_name,
        full_name=new_user.full_name,
        email=new_user.email,
        phone=new_user.phone,
        is_active=new_user.is_active,
    )


@router.put("/users/{user_id}", response_model=UserResponse, tags=["User Management"])
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("user:manage")),
):
    """Update user profile details or change assigned role."""
    user = db.query(User).filter(User.user_id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    if payload.role_id is not None:
        role = db.query(Role).filter(Role.role_id == payload.role_id).first()
        if not role:
            raise HTTPException(status_code=404, detail="Target role not found.")
        user.role_id = payload.role_id

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()

    if payload.email is not None:
        clean_email = payload.email.strip().lower()
        email_conflict = (
            db.query(User)
            .filter(User.email == clean_email, User.user_id != user_id)
            .first()
        )
        if email_conflict:
            raise HTTPException(status_code=400, detail="Email already in use.")
        user.email = clean_email

    if payload.phone is not None:
        user.phone = payload.phone

    if payload.password is not None:
        user.password_hash = get_password_hash(payload.password)

    log_audit_action(db, current_user["user_id"], "USER_UPDATED", "users", user.user_id)
    db.commit()
    db.refresh(user)

    role = db.query(Role).filter(Role.role_id == user.role_id).first()
    return UserResponse(
        user_id=user.user_id,
        role_id=user.role_id,
        role_name=role.role_name if role else None,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        is_active=user.is_active,
    )


@router.patch(
    "/users/{user_id}/status",
    response_model=UserResponse,
    tags=["User Management"],
)
def toggle_user_activation(
    user_id: int,
    payload: UserStatusUpdate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("user:manage")),
):
    """Activate or deactivate a user account."""
    if user_id == current_user["user_id"] and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own active account.",
        )

    user = db.query(User).filter(User.user_id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    user.is_active = payload.is_active
    action_type = "USER_ACTIVATED" if payload.is_active else "USER_DEACTIVATED"
    log_audit_action(db, current_user["user_id"], action_type, "users", user.user_id)
    db.commit()
    db.refresh(user)

    role = db.query(Role).filter(Role.role_id == user.role_id).first()
    return UserResponse(
        user_id=user.user_id,
        role_id=user.role_id,
        role_name=role.role_name if role else None,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        is_active=user.is_active,
    )


# ---------------------------------------------------------
# 3. ROLES & PERMISSIONS MANAGEMENT ENDPOINTS
# ---------------------------------------------------------

@router.get("/roles", response_model=list[RoleResponse], tags=["RBAC & Roles"])
def list_roles(
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """List all roles along with their assigned permission keys."""
    roles = db.query(Role).order_by(Role.role_id).all()
    results = []
    for r in roles:
        results.append(
            RoleResponse(
                role_id=r.role_id,
                role_name=r.role_name,
                description=r.description,
                is_active=r.is_active,
                created_at=r.created_at,
                permissions=_get_role_permissions(db, r.role_id),
            )
        )
    return results


@router.post(
    "/roles",
    response_model=RoleResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["RBAC & Roles"],
)
def create_role(
    payload: RoleCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_roles("System Admin")),
):
    """Create a new security role (System Admin only)."""
    existing = db.query(Role).filter(Role.role_name == payload.role_name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Role name already exists.")

    new_role = Role(
        role_name=payload.role_name,
        description=payload.description,
        is_active=payload.is_active,
    )
    db.add(new_role)
    db.flush()
    log_audit_action(db, current_user["user_id"], "ROLE_CREATED", "roles", new_role.role_id)
    db.commit()
    db.refresh(new_role)

    return RoleResponse(
        role_id=new_role.role_id,
        role_name=new_role.role_name,
        description=new_role.description,
        is_active=new_role.is_active,
        created_at=new_role.created_at,
        permissions=[],
    )


@router.put(
    "/roles/{role_id}/permissions",
    response_model=RoleResponse,
    tags=["RBAC & Roles"],
)
def assign_permissions_to_role(
    role_id: int,
    payload: RolePermissionAssignRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_roles("System Admin")),
):
    """Assign or update permission keys for a specific role (System Admin only)."""
    role = db.query(Role).filter(Role.role_id == role_id).first()
    if not role:
        raise HTTPException(status_code=404, detail="Role not found.")

    db.query(RolePermission).filter(RolePermission.role_id == role_id).delete()

    assigned_keys = []
    for key in payload.permission_keys:
        perm = db.query(Permission).filter(Permission.permission_key == key).first()
        if perm:
            db.add(RolePermission(role_id=role_id, permission_id=perm.permission_id))
            assigned_keys.append(key)

    log_audit_action(db, current_user["user_id"], "ROLE_PERMISSIONS_UPDATED", "roles", role_id)
    db.commit()
    db.refresh(role)

    return RoleResponse(
        role_id=role.role_id,
        role_name=role.role_name,
        description=role.description,
        is_active=role.is_active,
        created_at=role.created_at,
        permissions=assigned_keys,
    )


@router.get(
    "/permissions",
    response_model=list[PermissionResponse],
    tags=["RBAC & Roles"],
)
def list_permissions(
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """List all available granular permission keys in the system."""
    return db.query(Permission).order_by(Permission.permission_id).all()


# ---------------------------------------------------------
# 4. SECURITY AUDIT LOGS & EXPORT
# ---------------------------------------------------------

@router.get(
    "/audit-logs",
    response_model=list[AuditLogResponse],
    tags=["Audit & Compliance"],
)
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    entity_name: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("audit:view")),
):
    """Retrieve security and operational audit trail entries."""
    query = db.query(AuditLog, User).outerjoin(User, AuditLog.user_id == User.user_id)
    if entity_name and entity_name.strip():
        query = query.filter(AuditLog.entity_name == entity_name.strip())
    rows = query.order_by(AuditLog.audit_id.desc()).limit(limit).all()

    return [
        AuditLogResponse(
            audit_id=log.audit_id,
            user_id=log.user_id,
            user_name=usr.full_name if usr else "System",
            user_email=usr.email if usr else None,
            action=log.action,
            entity_name=log.entity_name,
            entity_id=log.entity_id,
            created_at=log.created_at,
        )
        for log, usr in rows
    ]


@router.get("/audit-logs/export", tags=["Audit & Compliance"])
def export_audit_logs_csv(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("audit:view")),
):
    """Export audit logs as CSV for compliance review."""
    rows = (
        db.query(AuditLog, User)
        .outerjoin(User, AuditLog.user_id == User.user_id)
        .order_by(AuditLog.audit_id.desc())
        .limit(500)
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Audit ID", "Timestamp", "User", "Email", "Action", "Entity", "Entity ID"])
    for log, usr in rows:
        writer.writerow([
            log.audit_id,
            str(log.created_at),
            usr.full_name if usr else "System",
            usr.email if usr else "",
            log.action,
            log.entity_name,
            log.entity_id or "",
        ])

    output.seek(0)
    filename = f"Hayleys_Security_Audit_{datetime.now().strftime('%Y%m%d')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------
# 5. LIVE NOTIFICATIONS & REORDER ALERTS FEED
# ---------------------------------------------------------

@router.get(
    "/notifications",
    response_model=NotificationsListResponse,
    tags=["Notifications"],
)
def list_notifications(
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """Return user notifications combined with live open stock reorder alerts."""
    items: list[NotificationItemResponse] = []

    perms = set(current_user.get("permissions", []))
    can_see_alerts = (
        current_user["role_name"] == "System Admin"
        or "inventory:view" in perms
        or "dashboard:view" in perms
    )
    if can_see_alerts:
        alert_rows = (
            db.query(ReorderAlert, InventoryBalance, Product)
            .join(InventoryBalance, ReorderAlert.balance_id == InventoryBalance.balance_id)
            .join(Product, InventoryBalance.product_id == Product.product_id)
            .filter(ReorderAlert.alert_status == "OPEN", Product.is_active.is_(True))
            .order_by(ReorderAlert.alert_id.desc())
            .limit(10)
            .all()
        )
        for alert, bal, prod in alert_rows:
            qty = float(bal.quantity_on_hand or 0)
            reorder = float(bal.reorder_level or 0)
            severity = "Out of Stock" if qty <= 0 else "Low Stock Alert"
            items.append(
                NotificationItemResponse(
                    notification_id=-int(alert.alert_id),
                    title=f"{severity}: {prod.sku}",
                    message=f"{prod.product_name} has {qty:g} left (reorder level: {reorder:g}).",
                    is_read=False,
                    category="alert",
                    link="/inventory",
                    created_at=alert.created_at,
                )
            )

    db_notifs = (
        db.query(Notification)
        .filter(Notification.user_id == current_user["user_id"])
        .order_by(Notification.notification_id.desc())
        .limit(15)
        .all()
    )
    for n in db_notifs:
        items.append(
            NotificationItemResponse(
                notification_id=int(n.notification_id),
                title=n.title,
                message=n.message,
                is_read=n.is_read,
                category="system",
                link="/dashboard",
                created_at=n.created_at,
            )
        )

    unread_count = sum(1 for i in items if not i.is_read)
    return NotificationsListResponse(unread_count=unread_count, items=items)


@router.patch("/notifications/read-all", tags=["Notifications"])
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """Mark all personal notifications for the current user as read."""
    db.query(Notification).filter(
        Notification.user_id == current_user["user_id"],
        Notification.is_read.is_(False),
    ).update({"is_read": True})
    db.commit()
    return {"status": "success"}


@router.patch("/notifications/{notification_id}/read", tags=["Notifications"])
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """Mark a single notification as read (negative IDs represent live reorder alerts)."""
    if notification_id < 0:
        alert_id = abs(notification_id)
        alert = db.query(ReorderAlert).filter(ReorderAlert.alert_id == alert_id).first()
        if alert and alert.alert_status == "OPEN":
            alert.alert_status = "ACKNOWLEDGED"
            db.commit()
        return {"status": "acknowledged"}

    notif = (
        db.query(Notification)
        .filter(
            Notification.notification_id == notification_id,
            Notification.user_id == current_user["user_id"],
        )
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    return {"status": "read"}