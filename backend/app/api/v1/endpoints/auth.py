# HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
# File: backend/app/api/v1/endpoints/auth.py
# Purpose: Authentication, User Management CRUD, Activation/Deactivation, and RBAC endpoints.

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.database import get_db
from HeyleysInventorySystem.backend.app.models.security import (
    User,
    Role,
    Permission,
    RolePermission,
    AuditLog,
)
from HeyleysInventorySystem.backend.app.schemas.security import (
    LoginRequest,
    TokenResponse,
    UserProfileResponse,
    UserCreate,
    UserUpdate,
    UserStatusUpdate,
    UserResponse,
    RoleCreate,
    RoleResponse,
    PermissionCreate,
    PermissionResponse,
    RolePermissionAssignRequest,
)
from HeyleysInventorySystem.backend.app.core.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    get_current_user,
    require_permission,
    require_roles,
)

router = APIRouter()


# Helper function to record security audit trail logs
def log_audit_action(
    db: Session,
    user_id: int | None,
    action: str,
    entity_name: str,
    entity_id: int | None = None,
):
    audit_entry = AuditLog(
        user_id=user_id,
        action=action,
        entity_name=entity_name,
        entity_id=entity_id,
    )
    db.add(audit_entry)


# ---------------------------------------------------------
# 1. AUTHENTICATION & LOGIN ENDPOINTS (Task 4)
# ---------------------------------------------------------

@router.post("/auth/login", response_model=TokenResponse, tags=["Authentication"])
def login_user(credentials: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate user with email & password and return a JWT bearer token."""
    user = db.query(User).filter(User.email == credentials.email.lower()).first()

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

    # Fetch permissions for the user's role
    perms = (
        db.query(Permission.permission_key)
        .join(
            RolePermission,
            RolePermission.permission_id == Permission.permission_id,
        )
        .filter(RolePermission.role_id == role.role_id)
        .all()
    )
    permission_list = [p[0] for p in perms]

    # Generate JWT token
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


@router.get("/auth/me", response_model=UserProfileResponse, tags=["Authentication"])
def get_logged_in_user_profile(current_user: dict = Depends(get_current_user)):
    """Return currently authenticated user profile, role, and permissions."""
    return UserProfileResponse(**current_user)


# ---------------------------------------------------------
# 2. USER MANAGEMENT CRUD ENDPOINTS (Task 5)
# ---------------------------------------------------------

@router.get("/users", response_model=list[UserResponse], tags=["User Management"])
def list_users(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_permission("user:view")),
):
    """List all system users with their role names (Requires 'user:view' or System Admin)."""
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
    """Create a new user account with a hashed password (Admin / 'user:manage' only)."""
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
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
        full_name=payload.full_name,
        email=payload.email.lower(),
        password_hash=get_password_hash(payload.password),
        phone=payload.phone,
        is_active=payload.is_active,
    )
    db.add(new_user)
    db.flush()

    log_audit_action(
        db, current_user["user_id"], "USER_CREATED", "users", new_user.user_id
    )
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
        user.full_name = payload.full_name

    if payload.email is not None:
        email_conflict = (
            db.query(User)
            .filter(User.email == payload.email.lower(), User.user_id != user_id)
            .first()
        )
        if email_conflict:
            raise HTTPException(status_code=400, detail="Email already in use.")
        user.email = payload.email.lower()

    if payload.phone is not None:
        user.phone = payload.phone

    if payload.password is not None:
        user.password_hash = get_password_hash(payload.password)

    log_audit_action(
        db, current_user["user_id"], "USER_UPDATED", "users", user.user_id
    )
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
# 3. ROLES & PERMISSIONS MANAGEMENT ENDPOINTS (Task 5)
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
        perms = (
            db.query(Permission.permission_key)
            .join(
                RolePermission,
                RolePermission.permission_id == Permission.permission_id,
            )
            .filter(RolePermission.role_id == r.role_id)
            .all()
        )
        results.append(
            RoleResponse(
                role_id=r.role_id,
                role_name=r.role_name,
                description=r.description,
                is_active=r.is_active,
                created_at=r.created_at,
                permissions=[p[0] for p in perms],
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
    log_audit_action(
        db, current_user["user_id"], "ROLE_CREATED", "roles", new_role.role_id
    )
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

    # Clear existing role permissions and assign the new set
    db.query(RolePermission).filter(RolePermission.role_id == role_id).delete()

    assigned_keys = []
    for key in payload.permission_keys:
        perm = db.query(Permission).filter(Permission.permission_key == key).first()
        if perm:
            db.add(RolePermission(role_id=role_id, permission_id=perm.permission_id))
            assigned_keys.append(key)

    log_audit_action(
        db, current_user["user_id"], "ROLE_PERMISSIONS_UPDATED", "roles", role_id
    )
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