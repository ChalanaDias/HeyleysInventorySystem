from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from HeyleysInventorySystem.backend.app.db.database import get_db
from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance,
    StockMovement,
    ReorderAlert,
)
from HeyleysInventorySystem.backend.app.schemas.inventory import (
    InventoryBalanceResponse,
    StockMovementCreate,
    StockMovementResponse,
    ReorderAlertResponse,
)

router = APIRouter(prefix="/inventory", tags=["Inventory"])


@router.get("/balances", response_model=list[InventoryBalanceResponse])
def list_balances(db: Session = Depends(get_db)):
    return db.query(InventoryBalance).all()


@router.get("/movements", response_model=list[StockMovementResponse])
def list_movements(db: Session = Depends(get_db)):
    return db.query(StockMovement).all()


@router.post("/movements", response_model=StockMovementResponse, status_code=201)
def create_movement(payload: StockMovementCreate, db: Session = Depends(get_db)):
    if payload.quantity == 0:
        raise HTTPException(status_code=400, detail="Quantity must not be zero")
    movement = StockMovement(**payload.model_dump())
    db.add(movement)
    db.commit()
    db.refresh(movement)
    return movement


@router.get("/alerts", response_model=list[ReorderAlertResponse])
def list_alerts(db: Session = Depends(get_db)):
    return db.query(ReorderAlert).all()
