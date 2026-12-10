# HAYLEYS CONSUMER - STOCKPULSE IMS
# File: backend/app/models/settings.py
# Purpose: Persistent system and active warehouse hub settings table.

from sqlalchemy import Integer, String, Boolean, DateTime, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column

from HeyleysInventorySystem.backend.app.models.base import Base


class SystemSetting(Base):
    __tablename__ = "system_settings"

    setting_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=True
    )

    active_warehouse_id: Mapped[int | None] = mapped_column(
        ForeignKey("warehouses.warehouse_id"), nullable=True
    )

    sync_interval_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, default=10
    )

    min_safe_threshold: Mapped[int] = mapped_column(
        Integer, nullable=False, default=150
    )

    dual_auth_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )

    instant_alert_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )

    updated_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id"), nullable=True
    )

    updated_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )