// frontend/src/pages/UserROles.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { PERMISSION_GROUPS, ALL_PERMISSIONS_FLAT, hasPermission } from '../utils/permissions';
import { setCredentials } from '../store/slices/authSlice';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000/api';

const HUBS = [
  'All Facilities',
  'Central Distribution Hub',
  'North Distribution Hub',
  'South Distribution Hub',
  'East Distribution Hub',
];

const cx = (...values) => values.filter(Boolean).join(' ');

export default function UserROles() {
  const dispatch = useDispatch();
  const { token, user: currentUser } = useSelector((state) => state.auth);

  // Check current user's granular permissions for actions on this page
  const canManageUsers = hasPermission(currentUser, 'user:manage');
  const canManageRoles = hasPermission(currentUser, 'role:manage');
  const canViewAudit = hasPermission(currentUser, 'audit:view');

  const [roleObjects, setRoleObjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([
    {
      type: 'RBAC_POLICY_ACTIVE',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      message: 'Granular permission enforcement active across all modules.',
      error: false,
    },
  ]);

  const [tab, setTab] = useState('members');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All Roles');
  const [hubFilter, setHubFilter] = useState('All Facilities');
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Invite / Create User form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [inviteRole, setInviteRole] = useState('');

  // Create / Edit Role Permissions state
  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [selectedPermKeys, setSelectedPermKeys] = useState(['inventory:view']);
  const [editingRoleObj, setEditingRoleObj] = useState(null);

  // Edit User Role Assignment state
  const [editUser, setEditUser] = useState(null);
  const [newRole, setNewRole] = useState('');
  const [newHub, setNewHub] = useState('Central Distribution Hub');

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  function addEvent(type, message, error = false) {
    setEvents((prev) => [
      {
        type,
        message,
        error,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev,
    ]);
  }

  async function fetchBackendData() {
    try {
      const [rolesRes, usersRes] = await Promise.all([
        fetch(`${API_BASE}/v1/roles`, { headers: authHeaders }),
        fetch(`${API_BASE}/v1/users`, { headers: authHeaders }),
      ]);

      if (rolesRes.ok) {
        const rolesData = await rolesRes.json();
        setRoleObjects(rolesData);
        if (rolesData.length > 0 && !inviteRole) {
          setInviteRole(rolesData[0].role_name);
        }
      }

      if (usersRes.ok) {
        const usersData = await usersRes.json();
        const mappedUsers = usersData.map((u) => ({
          user_id: u.user_id,
          name: u.full_name,
          email: u.email,
          phone: u.phone || '',
          role: u.role_name || 'Unassigned',
          role_id: u.role_id,
          hub: u.role_name === 'System Admin' ? 'All Facilities' : 'Central Distribution Hub',
          activity: u.is_active ? 'Active Account' : 'Deactivated',
          mfa: 'JWT Bearer Verified',
          is_active: u.is_active,
          root: u.user_id === 1,
        }));
        setUsers(mappedUsers);
      }
    } catch (err) {
      setErrorMsg('Unable to load roles and users from backend.');
    }
  }

  useEffect(() => {
    fetchBackendData();
  }, [token]);

  const rolesList = useMemo(() => roleObjects.map((r) => r.role_name), [roleObjects]);

  const filtered = useMemo(
    () =>
      users.filter(
        (u) =>
          `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(query.toLowerCase()) &&
          (roleFilter === 'All Roles' || u.role === roleFilter) &&
          (hubFilter === 'All Facilities' || u.hub === hubFilter)
      ),
    [users, query, roleFilter, hubFilter]
  );

  function togglePermKey(key) {
    setSelectedPermKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function toggleModuleGroup(groupPermissions) {
    const groupKeys = groupPermissions.map((p) => p.key);
    const allSelected = groupKeys.every((k) => selectedPermKeys.includes(k));
    if (allSelected) {
      setSelectedPermKeys((prev) => prev.filter((k) => !groupKeys.includes(k)));
    } else {
      setSelectedPermKeys((prev) => Array.from(new Set([...prev, ...groupKeys])));
    }
  }

  // Create a new user in PostgreSQL
  async function sendInvite(e) {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !fullName.trim()) return;

    const targetRoleObj = roleObjects.find((r) => r.role_name === inviteRole) || roleObjects[0];
    if (!targetRoleObj) {
      setErrorMsg('Please select a valid security role.');
      return;
    }

    try {
      const endpoint = token ? `${API_BASE}/v1/users` : `${API_BASE}/v1/auth/register`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          role_id: targetRoleObj.role_id,
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password: password || 'Password@123',
          phone: phone.trim() || null,
          is_active: true,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to create user.');

      const createdUser = data.user || data;
      setUsers((prev) => [
        ...prev,
        {
          user_id: createdUser.user_id,
          name: createdUser.full_name,
          email: createdUser.email,
          phone: createdUser.phone,
          role: createdUser.role_name || targetRoleObj.role_name,
          role_id: createdUser.role_id,
          hub: 'Central Distribution Hub',
          activity: 'Active Account',
          mfa: 'JWT Bearer Verified',
          is_active: createdUser.is_active,
        },
      ]);

      addEvent('USER_CREATED', `Created user ${createdUser.full_name} (${createdUser.email}) as ${targetRoleObj.role_name}.`);
      setNotice(`User "${createdUser.full_name}" created with role "${targetRoleObj.role_name}".`);
      setFullName('');
      setEmail('');
      setPassword('');
      setPhone('');
      setModal(null);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  // Create a custom role AND save all selected granular permissions to PostgreSQL
  async function createRole(e) {
    e.preventDefault();
    setErrorMsg('');
    const name = customName.trim();
    if (!name) return;

    try {
      // 1. Create the role
      const res = await fetch(`${API_BASE}/v1/roles`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          role_name: name,
          description: customDesc.trim() || 'Custom manual permission role',
          is_active: true,
        }),
      });
      const createdRole = await res.json();
      if (!res.ok) throw new Error(createdRole.detail || 'Failed to create custom role.');

      // 2. Save selected granular permission_keys to PostgreSQL
      const permRes = await fetch(`${API_BASE}/v1/roles/${createdRole.role_id}/permissions`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          permission_keys: selectedPermKeys,
        }),
      });
      const updatedRoleWithPerms = await permRes.json();
      if (!permRes.ok) throw new Error(updatedRoleWithPerms.detail || 'Failed to assign permissions.');

      setRoleObjects((prev) => [...prev, updatedRoleWithPerms]);
      addEvent(
        'CUSTOM_ROLE_CREATED',
        `Role "${name}" created with ${selectedPermKeys.length} manual permissions.`
      );
      setCustomName('');
      setCustomDesc('');
      setSelectedPermKeys(['inventory:view']);
      setModal(null);
      setNotice(`Custom role "${name}" created with ${selectedPermKeys.length} permissions!`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  // Save updated permissions for an existing role
  async function saveRolePermissions(e) {
    e.preventDefault();
    if (!editingRoleObj) return;
    setErrorMsg('');

    try {
      const permRes = await fetch(`${API_BASE}/v1/roles/${editingRoleObj.role_id}/permissions`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          permission_keys: selectedPermKeys,
        }),
      });
      const updatedRole = await permRes.json();
      if (!permRes.ok) throw new Error(updatedRole.detail || 'Failed to update permissions.');

      setRoleObjects((prev) =>
        prev.map((r) => (r.role_id === updatedRole.role_id ? updatedRole : r))
      );

      // If the currently logged-in user belongs to this role, update their Redux session immediately
      if (currentUser && currentUser.role === updatedRole.role_name) {
        dispatch(
          setCredentials({
            token,
            user: {
              ...currentUser,
              permissions: updatedRole.permissions,
            },
          })
        );
      }

      addEvent(
        'ROLE_PERMISSIONS_UPDATED',
        `Updated permissions for role "${updatedRole.role_name}" (${updatedRole.permissions.length} active).`
      );
      setNotice(`Permissions updated for "${updatedRole.role_name}".`);
      setEditingRoleObj(null);
      setModal(null);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  // Update user's assigned role
  async function saveAssignment(e) {
    e.preventDefault();
    if (!editUser) return;
    setErrorMsg('');

    const targetRoleObj = roleObjects.find((r) => r.role_name === newRole);
    if (!targetRoleObj) return;

    try {
      const res = await fetch(`${API_BASE}/v1/users/${editUser.user_id}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          role_id: targetRoleObj.role_id,
          full_name: editUser.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Failed to update role.');

      setUsers((prev) =>
        prev.map((u) =>
          u.user_id === editUser.user_id
            ? { ...u, role: newRole, role_id: targetRoleObj.role_id, hub: newHub }
            : u
        )
      );
      addEvent('ROLE_ASSIGNMENT_CHANGED', `Updated ${editUser.name} to role ${newRole}.`);
      setModal(null);
      setNotice(`Role updated for ${editUser.name}.`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  // Activate or Deactivate user account
  async function toggleUserActive(targetUser) {
    if (targetUser.root) {
      setNotice('Root administrator cannot be deactivated.');
      return;
    }
    const nextActive = targetUser.is_active === false ? true : false;

    try {
      const res = await fetch(`${API_BASE}/v1/users/${targetUser.user_id}/status`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Failed to change user status.');
      }

      setUsers((prev) =>
        prev.map((u) =>
          u.user_id === targetUser.user_id
            ? { ...u, is_active: nextActive, activity: nextActive ? 'Active Account' : 'Deactivated' }
            : u
        )
      );
      addEvent(
        nextActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        `${targetUser.name} was ${nextActive ? 'activated' : 'deactivated'}.`,
        !nextActive
      );
      setNotice(`${targetUser.name} is now ${nextActive ? 'Active' : 'Deactivated'}.`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  const field = 'w-full rounded-xl border border-emerald-100 bg-[#effcf4] px-4 py-3 text-[#10271e] outline-none focus:border-emerald-500';
  const btn = 'rounded-xl border border-emerald-100 bg-white px-4 py-2.5 font-semibold text-[#064c34] hover:bg-emerald-50';
  const primary = 'rounded-xl bg-[#005b3d] px-5 py-3 font-semibold text-white hover:bg-[#007c55]';
  const card = 'rounded-2xl border border-[#d5eadf] bg-white shadow-sm';

  return (
    <div className="min-h-screen bg-[#f3faf6] px-4 pb-4 pt-24 text-[#0b251c] sm:px-6 sm:pb-6 lg:px-8 lg:pb-8">
      <div className="mx-auto max-w-[1250px]">
        <div className="mb-7 flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div>
            <p className="mb-2 text-xs font-bold tracking-widest text-[#4e786a]">
              SECURITY &amp; GOVERNANCE <span className="mx-2">/</span> <span className="text-[#005c40]">ACCESS MATRIX</span>
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">User Roles &amp; Permissions</h1>
            <p className="mt-2 max-w-[650px] text-lg leading-relaxed text-[#376b5b]">
              Manually assign granular module and function permissions to roles. Users only see pages and actions explicitly granted to their role.
            </p>
          </div>

          {/* Action buttons are strictly hidden unless the user has the corresponding permission */}
          <div className="flex shrink-0 flex-wrap gap-2 lg:w-[245px] lg:flex-col">
            {canViewAudit && (
              <button className={btn} onClick={() => setModal('audit')}>◴ &nbsp; Security Audit Trail</button>
            )}
            {canManageUsers && (
              <button className={btn} onClick={() => setModal('invite')}>♙ &nbsp; Invite / Add User</button>
            )}
            {canManageRoles && (
              <button
                className={primary}
                onClick={() => {
                  setCustomName('');
                  setCustomDesc('');
                  setSelectedPermKeys(['inventory:view']);
                  setModal('create');
                }}
              >
                ♧ &nbsp; Create Custom Role
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div role="status" className="mb-5 flex justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 font-medium">
            <span>{notice}</span>
            <button onClick={() => setNotice('')}>✕</button>
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="mb-5 flex justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 font-medium">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg('')}>✕</button>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className={cx(card, 'p-6')}>
            <p className="text-sm font-bold tracking-wide text-[#567e70]">TOTAL ACTIVE USERS</p>
            <p className="mt-3 text-4xl font-extrabold">
              {users.filter((u) => u.is_active !== false).length}{' '}
              <span className="text-base font-normal text-slate-500">of {users.length} Registered</span>
            </p>
          </div>

          <div className={cx(card, 'p-6')}>
            <p className="text-sm font-bold tracking-wide text-[#567e70]">DEFINED SECURITY ROLES</p>
            <p className="mt-3 text-4xl font-extrabold">
              {roleObjects.length}{' '}
              <span className="text-base font-normal text-slate-500">Roles in PostgreSQL</span>
            </p>
          </div>

          <div className={cx(card, 'p-6')}>
            <p className="text-sm font-bold tracking-wide text-[#567e70]">YOUR ACTIVE PERMISSIONS</p>
            <p className="mt-3 text-2xl font-extrabold text-emerald-800">
              {currentUser?.role === 'System Admin'
                ? `${ALL_PERMISSIONS_FLAT.length} (Full Admin)`
                : `${currentUser?.permissions?.length || 0} Functions Granted`}
            </p>
            <p className="text-xs text-slate-500 mt-1">Logged in as: {currentUser?.fullName} ({currentUser?.role})</p>
          </div>
        </div>

        {/* Tabs */}
        <div className={cx(card, 'my-6 flex flex-col gap-3 p-2 lg:flex-row lg:items-center')}>
          <button
            onClick={() => setTab('members')}
            className={cx('flex-1 rounded-xl px-4 py-4 font-semibold', tab === 'members' ? 'bg-[#005b3d] text-white' : 'text-[#345d50] hover:bg-emerald-50')}
          >
            ♧ &nbsp; Team Members &amp; Role Assignments ({users.length})
          </button>
          <button
            onClick={() => setTab('matrix')}
            className={cx('flex-1 rounded-xl px-4 py-4 font-semibold', tab === 'matrix' ? 'bg-[#005b3d] text-white' : 'text-[#345d50] hover:bg-emerald-50')}
          >
            ▦ &nbsp; Role Permission Matrix &amp; Manual Function Control ({roleObjects.length})
          </button>
        </div>

        {tab === 'members' ? (
          <>
            <div className={cx(card, 'mb-5 grid grid-cols-1 items-center gap-3 p-5 md:grid-cols-[1.5fr_1fr_auto]')}>
              <input
                className={field}
                placeholder="⌕  Filter by name, email, or role..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select className={field} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                <option>All Roles</option>
                {rolesList.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <button className={btn} onClick={fetchBackendData}>⟳ Refresh</button>
            </div>

            <div className={cx(card, 'overflow-x-auto')}>
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="bg-[#effcf4] text-xs font-bold tracking-wide text-[#325f51]">
                  <tr>
                    <th className="px-5 py-4">USER PROFILE</th>
                    <th className="px-5 py-4">ASSIGNED ROLE</th>
                    <th className="px-5 py-4">GRANTED FUNCTIONS</th>
                    <th className="px-5 py-4">STATUS</th>
                    {canManageUsers && <th className="px-5 py-4 text-right">ACTIONS</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((u) => {
                    const userRoleObj = roleObjects.find((r) => r.role_name === u.role);
                    const permCount = userRoleObj?.permissions?.length || 0;
                    return (
                      <tr key={u.email} className="border-t border-[#e1eee7] align-middle">
                        <td className="px-5 py-5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-100 text-sm font-bold text-emerald-700">
                              {u.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                            </div>
                            <div>
                              <div className="font-bold">
                                {u.name} {u.root && <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-800">ROOT</span>}
                              </div>
                              <div className="text-xs text-[#527d6c]">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5">
                          <span className="rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 font-semibold text-[#00623e]">
                            ♙ &nbsp; {u.role}
                          </span>
                        </td>
                        <td className="px-5">
                          <span className="text-xs font-bold text-emerald-900 bg-[#effcf4] border border-emerald-200 px-2.5 py-1 rounded-lg">
                            {permCount} Active Permissions
                          </span>
                        </td>
                        <td className="px-5">
                          <span className={u.is_active === false ? 'text-red-600 font-bold text-xs' : 'text-emerald-700 font-bold text-xs'}>
                            ● {u.activity}
                          </span>
                        </td>
                        {canManageUsers && (
                          <td className="px-5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                className={btn}
                                onClick={() => {
                                  setEditUser(u);
                                  setNewRole(u.role);
                                  setNewHub(u.hub);
                                  setModal('edit');
                                }}
                              >
                                ✎ Change Role
                              </button>
                              {!u.root && (
                                <button
                                  type="button"
                                  onClick={() => toggleUserActive(u)}
                                  className={cx(
                                    'rounded-xl px-3 py-2.5 text-xs font-bold border',
                                    u.is_active === false
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                      : 'border-red-200 bg-red-50 text-red-700'
                                  )}
                                >
                                  {u.is_active === false ? 'Activate' : 'Deactivate'}
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className={cx(card, 'p-5 sm:p-7')}>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold">Role Permissions &amp; Function Access Control</h2>
                <p className="mt-1 text-sm text-[#527d6c]">
                  View exact permissions assigned to each role. Click &ldquo;Edit Permissions&rdquo; to manually add or remove functions.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {roleObjects.map((roleObj) => (
                <div key={roleObj.role_id} className="rounded-xl border border-[#d5eadf] bg-[#f9fdfb] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 pb-3">
                    <div>
                      <h3 className="text-lg font-extrabold text-[#005b3d]">{roleObj.role_name}</h3>
                      <p className="text-xs text-slate-500">{roleObj.description || 'Custom security role'}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                        {roleObj.permissions?.length || 0} / {ALL_PERMISSIONS_FLAT.length} Functions Allowed
                      </span>
                      {canManageRoles && (
                        <button
                          className={btn}
                          onClick={() => {
                            setEditingRoleObj(roleObj);
                            setSelectedPermKeys(roleObj.permissions || []);
                            setModal('editRolePerms');
                          }}
                        >
                          ✎ Edit Permissions
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {(roleObj.permissions || []).length === 0 ? (
                      <span className="text-xs italic text-red-600">No permissions assigned — all modules hidden for this role.</span>
                    ) : (
                      (roleObj.permissions || []).map((permKey) => {
                        const found = ALL_PERMISSIONS_FLAT.find((p) => p.key === permKey);
                        return (
                          <span
                            key={permKey}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 shadow-sm"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                            {found ? found.label : permKey}
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {modal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#001d13]/60 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          {modal === 'audit' ? (
            <div className="w-full max-w-[560px] rounded-2xl bg-white p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-4 mb-4">
                <h2 className="text-xl font-bold">◴ Security Audit Trail</h2>
                <button onClick={() => setModal(null)}>✕</button>
              </div>
              <div className="space-y-3">
                {events.map((ev, i) => (
                  <div key={i} className={cx('rounded-xl border p-3', ev.error ? 'border-red-200 bg-red-50' : 'border-emerald-100 bg-emerald-50')}>
                    <div className="flex justify-between text-xs font-bold">
                      <span>{ev.type}</span>
                      <span>{ev.time}</span>
                    </div>
                    <p className="mt-1 text-sm">{ev.message}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="w-full max-w-[780px] rounded-2xl bg-white p-7 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="mb-5 flex items-center justify-between border-b border-emerald-100 pb-4">
                <h2 className="text-xl font-bold">
                  {modal === 'invite'
                    ? 'Create / Invite Warehouse User'
                    : modal === 'create'
                    ? 'Create Custom Role & Select Manual Permissions'
                    : modal === 'editRolePerms'
                    ? `Edit Manual Permissions: ${editingRoleObj?.role_name}`
                    : 'Change User Role Assignment'}
                </h2>
                <button onClick={() => setModal(null)}>✕</button>
              </div>

              {modal === 'invite' && (
                <form onSubmit={sendInvite} className="space-y-4">
                  <label className="block text-xs font-bold text-[#527d6c]">
                    FULL NAME
                    <input
                      required
                      className={cx(field, 'mt-1')}
                      placeholder="e.g. Kasun Jayawardena"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </label>
                  <label className="block text-xs font-bold text-[#527d6c]">
                    WORK EMAIL ADDRESS
                    <input
                      required
                      type="email"
                      className={cx(field, 'mt-1')}
                      placeholder="kasun@hayleys.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-bold text-[#527d6c]">
                      INITIAL PASSWORD
                      <input
                        required
                        type="password"
                        minLength={8}
                        className={cx(field, 'mt-1')}
                        placeholder="Min. 8 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </label>
                    <label className="block text-xs font-bold text-[#527d6c]">
                      PHONE NUMBER
                      <input
                        className={cx(field, 'mt-1')}
                        placeholder="+94771234567"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-bold text-[#527d6c]">
                    ASSIGN SECURITY ROLE
                    <select
                      className={cx(field, 'mt-1')}
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value)}
                    >
                      {rolesList.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex justify-end gap-2 border-t pt-4">
                    <button type="button" className={btn} onClick={() => setModal(null)}>Cancel</button>
                    <button type="submit" className={primary}>Create User Account</button>
                  </div>
                </form>
              )}

              {(modal === 'create' || modal === 'editRolePerms') && (
                <form onSubmit={modal === 'create' ? createRole : saveRolePermissions} className="space-y-5">
                  {modal === 'create' && (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label className="block text-xs font-bold text-[#527d6c]">
                        ROLE NAME
                        <input
                          required
                          className={cx(field, 'mt-1')}
                          placeholder="e.g. Junior Stock Clerk"
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                        />
                      </label>
                      <label className="block text-xs font-bold text-[#527d6c]">
                        ROLE DESCRIPTION
                        <input
                          className={cx(field, 'mt-1')}
                          placeholder="Describe allowed duties..."
                          value={customDesc}
                          onChange={(e) => setCustomDesc(e.target.value)}
                        />
                      </label>
                    </div>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <p className="text-xs font-bold text-[#005b3d] uppercase tracking-wider">
                        Select Allowed Pages &amp; Manual Functions ({selectedPermKeys.length} Selected)
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedPermKeys(ALL_PERMISSIONS_FLAT.map((p) => p.key))}
                          className="rounded-lg bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-200"
                        >
                          Select All ({ALL_PERMISSIONS_FLAT.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedPermKeys([])}
                          className="rounded-lg bg-red-50 px-3 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                        >
                          Clear All
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
                      {PERMISSION_GROUPS.map((group) => {
                        const groupKeys = group.permissions.map((p) => p.key);
                        const allChecked = groupKeys.every((k) => selectedPermKeys.includes(k));
                        return (
                          <div key={group.module} className="rounded-xl border border-emerald-100 bg-[#f7fcfa] p-4">
                            <div className="flex items-center justify-between border-b border-emerald-100 pb-2 mb-3">
                              <span className="text-xs font-extrabold text-[#005b3d] uppercase">{group.module}</span>
                              <button
                                type="button"
                                onClick={() => toggleModuleGroup(group.permissions)}
                                className="text-[11px] font-bold text-emerald-700 hover:underline"
                              >
                                {allChecked ? 'Unselect Module' : 'Select Entire Module'}
                              </button>
                            </div>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {group.permissions.map((perm) => (
                                <label
                                  key={perm.key}
                                  className={cx(
                                    'flex items-start gap-2.5 rounded-lg border p-2.5 text-xs cursor-pointer transition',
                                    selectedPermKeys.includes(perm.key)
                                      ? 'border-[#005b3d] bg-emerald-50/90 font-bold text-[#0b251c]'
                                      : 'border-gray-200 bg-white text-slate-600'
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    className="mt-0.5 h-4 w-4 accent-[#005b3d]"
                                    checked={selectedPermKeys.includes(perm.key)}
                                    onChange={() => togglePermKey(perm.key)}
                                  />
                                  <div>
                                    <div>{perm.label}</div>
                                    <div className="text-[10px] font-mono text-slate-400">{perm.key}</div>
                                  </div>
                                </label>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 border-t pt-4">
                    <button type="button" className={btn} onClick={() => setModal(null)}>Cancel</button>
                    <button type="submit" className={primary}>
                      {modal === 'create' ? 'Create Role & Save Permissions' : 'Save Updated Permissions'}
                    </button>
                  </div>
                </form>
              )}

              {modal === 'edit' && (
                <form onSubmit={saveAssignment} className="space-y-4">
                  <p className="font-bold text-base">{editUser?.name} ({editUser?.email})</p>
                  <label className="block text-xs font-bold text-[#527d6c]">
                    ASSIGNED SECURITY ROLE
                    <select
                      className={cx(field, 'mt-1')}
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value)}
                      disabled={editUser?.root}
                    >
                      {rolesList.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex justify-end gap-2 border-t pt-4">
                    <button type="button" className={btn} onClick={() => setModal(null)}>Cancel</button>
                    <button type="submit" className={primary}>Save Role Assignment</button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}