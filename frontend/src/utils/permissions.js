// frontend/src/utils/permissions.js
import { useSelector } from 'react-redux';

// Complete categorized catalog of all manual permissions in the system
export const PERMISSION_GROUPS = [
  {
    module: 'Dashboard & Analytics',
    permissions: [
      { key: 'dashboard:view', label: 'View Executive Dashboard' },
      { key: 'forecast:view', label: 'View AI Demand Forecasting' },
      { key: 'forecast:run', label: 'Run AI Forecast Simulations' },
    ],
  },
  {
    module: 'Inventory & SKU Catalog',
    permissions: [
      { key: 'inventory:view', label: 'View Inventory Page & SKUs' },
      { key: 'inventory:create', label: 'Add New SKU (+ Add New SKU Button)' },
      { key: 'inventory:edit', label: 'Edit Existing SKU Details' },
      { key: 'inventory:adjust', label: 'Batch Adjust Stock Quantities' },
      { key: 'inventory:export', label: 'Export Inventory Registry' },
    ],
  },
  {
    module: 'Purchase Orders & Suppliers',
    permissions: [
      { key: 'po:view', label: 'View Purchase Orders Page' },
      { key: 'po:create', label: 'Create / Edit Purchase Orders' },
      { key: 'po:approve', label: 'Approve / Reject Purchase Orders' },
      { key: 'po:export', label: 'Export Purchase Orders' },
      { key: 'suppliers:view', label: 'View Suppliers Directory' },
      { key: 'suppliers:manage', label: 'Add / Edit Suppliers' },
    ],
  },
  {
    module: 'Inbound GRN & Outbound Sales/POS',
    permissions: [
      { key: 'grn:view', label: 'View GRN Inbound Page' },
      { key: 'grn:receive', label: 'Record & Verify GRN Receipts' },
      { key: 'sales_order:view', label: 'View Sales & POS Orders' },
      { key: 'sales_order:create', label: 'Create POS / Dispatch Orders' },
      { key: 'sales_order:approve', label: 'Approve Sales Orders' },
    ],
  },
  {
    module: 'Returns & Quality Assurance (RMA)',
    permissions: [
      { key: 'returns:view', label: 'View Returns & RMA Page' },
      { key: 'returns:create', label: 'Create RMA Return Tickets' },
      { key: 'returns:manage', label: 'Approve / Quarantine / Restock Returns' },
    ],
  },
  {
    module: 'Users, Roles, Audit & Settings',
    permissions: [
      { key: 'user:view', label: 'View User Roles & Access Matrix Page' },
      { key: 'user:manage', label: 'Create, Edit & Activate/Deactivate Users' },
      { key: 'role:manage', label: 'Create Custom Roles & Edit Permissions' },
      { key: 'audit:view', label: 'View & Export Security Audit Trail' },
      { key: 'settings:view', label: 'View System Settings Page' },
      { key: 'settings:manage', label: 'Modify Warehouse Hubs & Settings' },
    ],
  },
];

export const ALL_PERMISSIONS_FLAT = PERMISSION_GROUPS.flatMap((g) => g.permissions);

/**
 * Check if the logged-in user has a specific permission (or any of an array of permissions).
 */
export function hasPermission(user, requiredPermission) {
  if (!user) return false;
  if (user.role === 'System Admin') return true;
  if (!requiredPermission) return true;

  const userPerms = Array.isArray(user.permissions) ? user.permissions : [];
  if (Array.isArray(requiredPermission)) {
    return requiredPermission.some((perm) => userPerms.includes(perm));
  }
  return userPerms.includes(requiredPermission);
}

/**
 * Wrapper component that completely hides children if the user lacks the required permission.
 */
export function Can({ permission, children, fallback = null }) {
  const { user } = useSelector((state) => state.auth);
  if (!hasPermission(user, permission)) {
    return fallback;
  }
  return children;
}