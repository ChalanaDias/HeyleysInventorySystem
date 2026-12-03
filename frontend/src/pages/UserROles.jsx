import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import apiClient from '../api/apiClient';
import { Can, hasPermission } from '../utils/permissions';

const SVG = {
  Users: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
      <circle cx="9" cy="7" r="4"></circle>
      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
    </svg>
  ),
  Plus: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19"></line>
      <line x1="5" y1="12" x2="19" y2="12"></line>
    </svg>
  ),
  Key: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path>
    </svg>
  ),
  Check: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
  ),
};

export default function UserRoles() {
  const { user: currentUser } = useSelector((state) => state.auth);
  const canViewUsers = hasPermission(currentUser, ['user:view', 'user:manage']);
  const canManageUsers = hasPermission(currentUser, 'user:manage');
  const canManageRoles = hasPermission(currentUser, 'role:manage');

  const [activeTab, setActiveTab] = useState(canViewUsers ? 'users' : 'roles');

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [permissionsList, setPermissionsList] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUser, setNewUser] = useState({
    full_name: '',
    email: '',
    password: '',
    role_id: '',
    phone: '',
  });
  const [creatingUser, setCreatingUser] = useState(false);

  const [selectedRoleForPerms, setSelectedRoleForPerms] = useState(null);
  const [rolePermsDraft, setRolePermsDraft] = useState([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const [showCreateRoleModal, setShowCreateRoleModal] = useState(false);
  const [newRole, setNewRole] = useState({ role_name: '', description: '' });

  async function fetchAllData() {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const promises = [
        apiClient.get('/api/v1/roles'),
        apiClient.get('/api/v1/permissions'),
      ];
      if (canViewUsers) {
        promises.unshift(apiClient.get('/api/v1/users'));
      }

      const results = await Promise.all(promises);
      if (canViewUsers) {
        setUsers(results[0].data || []);
        setRoles(results[1].data || []);
        setPermissionsList(results[2].data || []);
      } else {
        setRoles(results[0].data || []);
        setPermissionsList(results[1].data || []);
      }

      if (results[1]?.data?.length > 0 && !newUser.role_id) {
        setNewUser((prev) => ({ ...prev, role_id: results[1].data[0].role_id }));
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to load RBAC data.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    fetchAllData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewUsers]);

  if (!canViewUsers && !canManageRoles) {
    return null;
  }

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreatingUser(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await apiClient.post('/api/v1/users', {
        full_name: newUser.full_name,
        email: newUser.email,
        password: newUser.password,
        role_id: Number(newUser.role_id),
        phone: newUser.phone || null,
        is_active: true,
      });
      setUsers((prev) => [...prev, res.data]);
      setSuccessMsg(`User ${res.data.full_name} created with role ${res.data.role_name}.`);
      setShowAddUserModal(false);
      setNewUser({
        full_name: '',
        email: '',
        password: '',
        role_id: roles[0]?.role_id || '',
        phone: '',
      });
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to create user.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserStatus = async (u) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await apiClient.patch(`/api/v1/users/${u.user_id}/status`, {
        is_active: !u.is_active,
      });
      setUsers((prev) => prev.map((item) => (item.user_id === u.user_id ? res.data : item)));
      setSuccessMsg(`User ${res.data.full_name} is now ${res.data.is_active ? 'ACTIVE' : 'INACTIVE'}.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Cannot modify user status.');
    }
  };

  const openPermissionMatrix = (roleObj) => {
    setSelectedRoleForPerms(roleObj);
    setRolePermsDraft([...(roleObj.permissions || [])]);
  };

  const togglePermissionKey = (key) => {
    setRolePermsDraft((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSaveRolePermissions = async () => {
    if (!selectedRoleForPerms) return;
    setSavingPerms(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await apiClient.put(
        `/api/v1/roles/${selectedRoleForPerms.role_id}/permissions`,
        { permission_keys: rolePermsDraft }
      );
      setRoles((prev) =>
        prev.map((r) => (r.role_id === selectedRoleForPerms.role_id ? res.data : r))
      );
      setSuccessMsg(`Permissions updated for role "${res.data.role_name}".`);
      setSelectedRoleForPerms(null);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to save role permissions.');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleCreateRole = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await apiClient.post('/api/v1/roles', newRole);
      setRoles((prev) => [...prev, res.data]);
      setSuccessMsg(`New security role "${res.data.role_name}" created.`);
      setShowCreateRoleModal(false);
      setNewRole({ role_name: '', description: '' });
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to create role.');
    }
  };

  return (
    <div className="min-h-screen bg-[#f3faf6] pt-24 pb-10 px-4 sm:px-6 lg:px-8 text-[#10251d] font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#006241] bg-[#eef7f2] px-2.5 py-1 rounded border border-[#bce3d0]">
              RBAC SECURITY &amp; IDENTITY
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#10251d] mt-2">
              User Accounts &amp; Role Access Control
            </h1>
            <p className="text-gray-500 text-sm mt-1">
              Provision staff accounts, enforce least-privilege role permissions, and manage user status.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {activeTab === 'users' ? (
              <Can permission="user:manage">
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(true)}
                  className="inline-flex items-center gap-2 bg-[#006241] hover:bg-[#004e34] text-white text-sm font-bold px-4 py-2.5 rounded-lg shadow-sm transition-colors"
                >
                  <SVG.Plus /> Add User Account
                </button>
              </Can>
            ) : (
              <Can permission="role:manage">
                <button
                  type="button"
                  onClick={() => setShowCreateRoleModal(true)}
                  className="inline-flex items-center gap-2 bg-[#006241] hover:bg-[#004e34] text-white text-sm font-bold px-4 py-2.5 rounded-lg shadow-sm transition-colors"
                >
                  <SVG.Plus /> Create Role
                </button>
              </Can>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm font-medium flex justify-between items-center">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="text-red-500 font-bold ml-4">&times;</button>
          </div>
        )}
        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-sm font-medium flex justify-between items-center">
            <span>{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} className="text-emerald-500 font-bold ml-4">&times;</button>
          </div>
        )}

        <div className="flex gap-2 bg-white p-1.5 rounded-xl border border-gray-200 w-fit shadow-xs">
          {canViewUsers && (
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'users'
                  ? 'bg-[#006241] text-white shadow-xs'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <SVG.Users /> System Users ({users.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('roles')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'roles'
                ? 'bg-[#006241] text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <SVG.Key /> Roles &amp; Permission Matrix ({roles.length})
          </button>
        </div>

        {isLoading ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-500 text-sm">
            Loading identity &amp; RBAC records from PostgreSQL...
          </div>
        ) : activeTab === 'users' ? (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#eef7f2] border-b border-gray-200 text-[11px] font-bold text-[#0d5236] uppercase tracking-wider">
                    <th className="py-3.5 px-5">User / Staff Member</th>
                    <th className="py-3.5 px-5">Email &amp; Phone</th>
                    <th className="py-3.5 px-5">Assigned Role</th>
                    <th className="py-3.5 px-5">Account Status</th>
                    {canManageUsers && <th className="py-3.5 px-5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm">
                  {users.map((u) => (
                    <tr key={u.user_id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-[#10251d]">{u.full_name}</div>
                        <div className="text-[11px] text-gray-400">User ID #{u.user_id}</div>
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="text-xs font-semibold text-gray-800">{u.email}</div>
                        <div className="text-[11px] text-gray-400">{u.phone || '—'}</div>
                      </td>
                      <td className="py-3.5 px-5">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#eef7f2] text-[#006241] border border-[#bce3d0]">
                          {u.role_name}
                        </span>
                      </td>
                      <td className="py-3.5 px-5">
                        {u.is_active ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500" /> Inactive
                          </span>
                        )}
                      </td>
                      {canManageUsers && (
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleUserStatus(u)}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-colors ${
                              u.is_active
                                ? 'border-red-200 text-red-600 hover:bg-red-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {roles.map((r) => (
              <div
                key={r.role_id}
                className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-extrabold text-[#10251d]">{r.role_name}</h3>
                    <span className="text-[11px] font-bold bg-gray-100 text-gray-600 px-2 py-0.5 rounded">
                      {r.permissions?.length || 0} perms
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{r.description || 'Enterprise security role'}</p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(r.permissions || []).slice(0, 6).map((perm) => (
                      <span
                        key={perm}
                        className="text-[10px] font-mono font-semibold bg-[#f3faf6] text-[#006241] border border-[#cce9d9] px-2 py-0.5 rounded"
                      >
                        {perm}
                      </span>
                    ))}
                    {(r.permissions?.length || 0) > 6 && (
                      <span className="text-[10px] font-bold text-gray-400 px-1 py-0.5">
                        +{r.permissions.length - 6} more
                      </span>
                    )}
                  </div>
                </div>

                <Can permission="role:manage">
                  <button
                    type="button"
                    onClick={() => openPermissionMatrix(r)}
                    className="w-full py-2 rounded-xl border border-[#006241] text-[#006241] hover:bg-[#006241] hover:text-white text-xs font-bold transition-colors"
                  >
                    Configure Permissions
                  </button>
                </Can>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add User Modal */}
      {showAddUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h2 className="text-lg font-extrabold text-[#10251d]">Add New System User</h2>
            <input
              required
              placeholder="Full Name *"
              value={newUser.full_name}
              onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="email"
              placeholder="Email Address *"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="password"
              placeholder="Password (min 8 chars) *"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <select
              value={newUser.role_id}
              onChange={(e) => setNewUser({ ...newUser, role_id: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              {roles.map((r) => (
                <option key={r.role_id} value={r.role_id}>
                  {r.role_name}
                </option>
              ))}
            </select>
            <input
              placeholder="Phone (optional)"
              value={newUser.phone}
              onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingUser}
                className="rounded-lg bg-[#006241] px-4 py-2 text-xs font-bold text-white"
              >
                {creatingUser ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Role Modal */}
      {showCreateRoleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateRole}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h2 className="text-lg font-extrabold text-[#10251d]">Create Security Role</h2>
            <input
              required
              placeholder="Role Name *"
              value={newRole.role_name}
              onChange={(e) => setNewRole({ ...newRole, role_name: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              placeholder="Role Description"
              value={newRole.description}
              onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateRoleModal(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#006241] px-4 py-2 text-xs font-bold text-white"
              >
                Save Role
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Permission Matrix Modal */}
      {selectedRoleForPerms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div>
              <h2 className="text-lg font-extrabold text-[#10251d]">
                Permissions — {selectedRoleForPerms.role_name}
              </h2>
              <p className="text-xs text-gray-500">
                Select granular permission keys assigned to this role.
              </p>
            </div>

            <div className="overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 py-1">
              {permissionsList.map((perm) => {
                const checked = rolePermsDraft.includes(perm.permission_key);
                return (
                  <label
                    key={perm.permission_id}
                    className={`flex items-center gap-2 rounded-lg border p-2.5 text-xs cursor-pointer ${
                      checked
                        ? 'border-[#006241] bg-[#eef7f2] font-bold text-[#006241]'
                        : 'border-gray-200 text-gray-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermissionKey(perm.permission_key)}
                      className="accent-[#006241]"
                    />
                    <span className="font-mono">{perm.permission_key}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setSelectedRoleForPerms(null)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={handleSaveRolePermissions}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#006241] px-4 py-2 text-xs font-bold text-white"
              >
                <SVG.Check /> {savingPerms ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}