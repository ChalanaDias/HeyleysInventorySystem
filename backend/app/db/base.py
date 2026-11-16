
# HAYLEYS CONSUMER
# INVENTORY MANAGEMENT SYSTEM
# Shared SQLAlchemy Base

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """
    Shared declarative base for all SQLAlchemy models.

    All model classes must inherit from this Base
    so SQLAlchemy can register their tables in
    the same metadata collection.
    """
    pass
