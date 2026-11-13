#MODELS PACKAGE INITIALISATION
#Import all model classes so they are registered
#in the shared SQLAlchemy metadata.

from .security import *
from .product import *
from .inventory import *
from .purchasing import *
from .sales import *
from .invoicing import *
from HeyleysInventorySystem.backend.app.models.base import Base

#Security and administration models
from HeyleysInventorySystem.backend.app.models.security import (
    Role,
    User,
    Permission,
    RolePermission,
    PasswordResetToken,
    Notification,
    AuditLog,
    SystemLog
)

#Product and warehouse models
from HeyleysInventorySystem.backend.app.models.product import (
    ProductCategory,
    UnitOfMeasure,
    Product,
    Warehouse,
    StorageLocation
)

#Inventory models
from HeyleysInventorySystem.backend.app.models.inventory import (
    InventoryBalance,
    StockMovement,
    ReorderAlert
)

#Purchasing models
from HeyleysInventorySystem.backend.app.models.purchasing import (
    Supplier,
    PurchaseOrder,
    PurchaseOrderItem,
    GoodsReceipt,
    GoodsReceiptItem
)

#Sales models
from HeyleysInventorySystem.backend.app.models.sales import (
    Customer,
    SalesOrder,
    SalesOrderItem,
    SalesOrderApproval,
    SalesOrderFulfilment,
    FulfilmentItem,
    SalesReturn,
    SalesReturnItem
)

#Invoicing models
from HeyleysInventorySystem.backend.app.models.invoicing import (
    Invoice,
    InvoiceItem
)
