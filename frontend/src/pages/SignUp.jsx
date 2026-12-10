import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import apiClient from '../api/apiClient';
import { setCredentials } from '../store/slices/authSlice';

const roles = [
  'Inventory Controller',
  'Warehouse Manager',
  'Procurement Specialist',
  'QA Auditor',
  'Logistics Dispatcher',
];

const initialForm = {
  name: '',
  email: '',
  phone: '',
  role: 'Inventory Controller',
  password: '',
  confirmPassword: '',
  agreed: false,
};

function validatePasswordComplexity(password) {
  if (password.length < 8) return 'Password must contain at least 8 characters.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least one lowercase letter.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number.';
  if (!/[^A-Za-z0-9\s]/.test(password)) return 'Password must contain at least one symbol.';
  return '';
}

function getPasswordChecks(password) {
  return [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'Uppercase & lowercase letters', met: /[A-Z]/.test(password) && /[a-z]/.test(password) },
    { label: 'At least one number', met: /[0-9]/.test(password) },
    { label: 'At least one symbol', met: /[^A-Za-z0-9\s]/.test(password) },
  ];
}

export default function SignUp() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const update = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const passwordError = validatePasswordComplexity(form.password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!form.agreed) {
      setError('Please confirm the Hayleys IMS compliance terms.');
      return;
    }

    setLoading(true);
    try {
      const response = await apiClient.post('/api/v1/auth/register', {
        full_name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || null,
        role_name: form.role,
        password: form.password,
      });

      const data = response.data;
      const user = {
        ...data.user,
        userId: data.user.user_id,
        fullName: data.user.full_name,
        role: data.user.role_name,
      };

      dispatch(setCredentials({ token: data.access_token, user }));
      navigate('/inventory', { replace: true });
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const checks = getPasswordChecks(form.password);
  const inputClass =
    'w-full rounded-xl bg-[#f5f9f6] border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#054332] focus:ring-2 focus:ring-emerald-700/20';

  return (
    <div className="min-h-screen bg-[#021e15] text-slate-200 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg rounded-[28px] border border-emerald-800/80 bg-[#f5fbf7] p-6 sm:p-8 text-slate-900 shadow-2xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-700">
              Hayleys StockPulse IMS
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900">Create Account</h1>
          </div>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
          >
            ← Back to Sign In
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
              Full Name *
            </label>
            <input
              required
              type="text"
              placeholder="e.g. Nimal Perera"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Corporate Email *
              </label>
              <input
                required
                type="email"
                placeholder="name@hayleys.com"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="+94 77 123 4567"
                value={form.phone}
                onChange={(e) => update('phone', e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
              Operational Role *
            </label>
            <select
              value={form.role}
              onChange={(e) => update('role', e.target.value)}
              className={inputClass}
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Password *
              </label>
              <input
                required
                type="password"
                placeholder="Strong password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Confirm Password *
              </label>
              <input
                required
                type="password"
                placeholder="Repeat password"
                value={form.confirmPassword}
                onChange={(e) => update('confirmPassword', e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-emerald-50/70 p-3 text-[11px]">
            {checks.map((c) => (
              <span
                key={c.label}
                className={c.met ? 'font-bold text-emerald-700' : 'text-slate-500'}
              >
                {c.met ? '✓' : '○'} {c.label}
              </span>
            ))}
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={form.agreed}
              onChange={(e) => update('agreed', e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#054332]"
            />
            <span>
              I agree to Hayleys Consumer RBAC security policies and immutable stock audit logging.
            </span>
          </label>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#054332] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#0a5a43] disabled:opacity-50"
          >
            {loading ? 'Creating Account...' : 'Register & Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}