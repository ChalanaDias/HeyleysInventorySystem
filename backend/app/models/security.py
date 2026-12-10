#SECURITY AND ADMINISTRATION MODELS
#File: security.py
#Tables:
#1. roles
#2. users
#3. permissions
#4. role_permissions
#5. password_reset_tokens
#6. notifications
#7. audit_logs
#8. system_logs


from sqlalchemy import (
    Integer, BigInteger, String, Text, Boolean,
    DateTime, ForeignKey, CheckConstraint, Index, func
)
from sqlalchemy.orm import Mapped, mapped_column

from HeyleysInventorySystem.backend.app.models.base import Base, TimestampMixin, ActiveMixin



#1. ROLE MODEL


class Role(Base, TimestampMixin, ActiveMixin):

    __tablename__ = "roles"

    #Primary key
    role_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    role_name: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True
    )

    description: Mapped[str | None] = mapped_column(Text)

    #Method to return role information
    def get_role_details(self):
        return f"Role: {self.role_name}"



#2. USER MODEL


class User(Base, ActiveMixin):

    __tablename__ = "users"

    user_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    #Foreign key referencing roles
    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.role_id"), nullable=False
    )

    full_name: Mapped[str] = mapped_column(String(150), nullable=False)

    email: Mapped[str] = mapped_column(
        String(255), nullable=False, unique=True
    )

    #Store hashed passwords, never plain-text passwords.
    password_hash: Mapped[str] = mapped_column(
        String(255), nullable=False
    )

    phone: Mapped[str | None] = mapped_column(String(30))

    #Method to display user details
    def get_user_details(self):
        return f"{self.full_name} - {self.email}"



#3. PERMISSION MODEL


class Permission(Base):

    __tablename__ = "permissions"

    permission_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    permission_key: Mapped[str] = mapped_column(
        String(100), nullable=False, unique=True
    )

    description: Mapped[str | None] = mapped_column(Text)



#4. ROLE PERMISSION MODEL

#This is a junction table connecting roles and permissions.
#It uses a composite primary key:
#role_id + permission_id.

class RolePermission(Base, TimestampMixin):

    __tablename__ = "role_permissions"

    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.role_id", ondelete="CASCADE"),
        primary_key=True
    )

    permission_id: Mapped[int] = mapped_column(
        ForeignKey("permissions.permission_id", ondelete="CASCADE"),
        primary_key=True
    )

    __table_args__ = (
        Index("ix_role_permissions_permission_id", "permission_id"),
    )



#5. PASSWORD RESET TOKEN MODEL


class PasswordResetToken(Base):

    __tablename__ = "password_reset_tokens"

    token_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False
    )

    token_hash: Mapped[str] = mapped_column(
        String(255), nullable=False
    )

    expires_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    used_at: Mapped[DateTime | None] = mapped_column(
        DateTime(timezone=True)
    )

    __table_args__ = (
        Index("ix_password_reset_tokens_user_id", "user_id"),
    )



#6. NOTIFICATION MODEL


class Notification(Base, TimestampMixin):

    __tablename__ = "notifications"

    notification_id: Mapped[int] = mapped_column(
        BigInteger, primary_key=True, autoincrement=True
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)

    message: Mapped[str] = mapped_column(Text, nullable=False)

    is_read: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )

    __table_args__ = (
        Index("ix_notifications_user_id", "user_id"),
    )



#7. AUDIT LOG MODEL


class AuditLog(Base, TimestampMixin):

    __tablename__ = "audit_logs"

    audit_id: Mapped[int] = mapped_column(
        BigInteger, primary_key=True, autoincrement=True
    )

    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id"), nullable=True
    )

    action: Mapped[str] = mapped_column(String(100), nullable=False)

    entity_name: Mapped[str] = mapped_column(String(100), nullable=False)

    entity_id: Mapped[int | None] = mapped_column(BigInteger)

    __table_args__ = (
        Index("ix_audit_logs_user_id", "user_id"),
    )



#8. SYSTEM LOG MODEL


class SystemLog(Base, TimestampMixin):

    __tablename__ = "system_logs"

    log_id: Mapped[int] = mapped_column(
        BigInteger, primary_key=True, autoincrement=True
    )

    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"),
        nullable=True
    )

    log_level: Mapped[str] = mapped_column(String(10), nullable=False)

    module: Mapped[str] = mapped_column(String(100), nullable=False)

    message: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "log_level IN ('DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL')",
            name="ck_system_logs_log_level"
        ),
        Index("ix_system_logs_user_id", "user_id"),
    )
