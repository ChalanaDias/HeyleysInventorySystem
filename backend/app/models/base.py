#HAYLEYS CONSUMER - INVENTORY MANAGEMENT SYSTEM
#File: base.py
#Purpose:
#Define common classes and reusable attributes for all models.
#OOP concepts:
#1. Inheritance
#2. Reusability
#3. Encapsulation

from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy import DateTime, Boolean, func


#BASE CLASS
#Every database model inherits from this class.
#SQLAlchemy uses this class to register database tables.

class Base(DeclarativeBase):
    pass


#TIMESTAMP MIXIN
#Provides a common created_at column.
#Models can inherit this class instead of repeating the column.

class TimestampMixin:

    created_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )


#ACTIVE STATUS MIXIN
#Provides an is_active column for models that need
#to identify active and inactive records.

class ActiveMixin:

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true"
    )
