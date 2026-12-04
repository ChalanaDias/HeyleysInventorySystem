
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';

import apiClient from '../api/apiClient';
import { setCredentials } from '../store/slices/authSlice';

const features = [
  {
    icon: '✦',
    title: 'Bayesian AI Models',
    description: 'Predict multi-channel demand spikes for Gillette, Healthcare & FMCG categories.',
  },
  {
    icon: '▣',
    title: 'Field POS Van Dispatch',
    description: 'Offline-ready Bluetooth thermal printing & live route GPS telemetry.',
  },
  {
    icon: '⇄',
    title: 'SAP S/4HANA ERP',
    description: 'Sub-second ledger synchronization across all 5 provincial hubs.',
  },
  {
    icon: '◇',
    title: 'Role-Based Access (RBAC)',
    description: 'Role-based access and audit trail support for stock transactions.',
  },
];

function Icon({ name, size = 18 }) {
  const paths = {
    mail: (
      <>
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
      </>
    ),
    lock: (
      <>
        <rect x="3" y="11" width="18" height="11" rx="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    eyeOff: (
      <>
        <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.67 2.68M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
        <path d="M2 2l20 20" />
      </>
    ),
    arrow: <path d="M5 12h14m-7-7 7 7-7 7" />,
    shield: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export default function Login() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');

  // ==========================================
  // LOGIN FUNCTION - BACKEND + REDUX
  // ==========================================

  async function handleSubmit(event) {
    event.preventDefault();

    if (!email.trim() || !password) {
      setNotice('Please enter your email and password.');
      return;
    }

    if (mode === 'signup') {
      navigate('/signup');
      return;
    }

    setLoading(true);
    setNotice('');

    try {
      // Connect to FastAPI authentication endpoint.
      const response = await apiClient.post('/api/v1/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      });

      const data = response.data;

      if (!data?.access_token || !data?.user) {
        throw new Error(
          'The server returned an unexpected login response.'
        );
      }

      // Convert backend user information into the
      // format used by the React frontend.

      const user = {
        ...data.user,
        userId: data.user.user_id,
        fullName: data.user.full_name,
        role: data.user.role_name,
      };

      // Save user and JWT token in Redux.
      // The Redux reducer also saves them in localStorage.

      dispatch(
        setCredentials({
          token: data.access_token,
          user: user,
        })
      );

      // Navigate after successful authentication.
      navigate('/inventory');

    } catch (error) {
      const detail = error.response?.data?.detail;

      setNotice(
        typeof detail === 'string'
          ? detail
          : error.message || 'Unable to sign in. Please try again.'
      );

    } finally {
      setLoading(false);
    }
  }

  // ==========================================
  // UI STYLING
  // ==========================================

  const inputWrap =
    'flex items-center rounded-xl bg-[#f5f9f6] border border-slate-200 focus-within:border-[#054332] focus-within:ring-2 focus-within:ring-emerald-700/20 transition-all';

  const tab = (selected) =>
    `w-1/2 rounded-full px-3 py-3 text-xs font-bold transition ${
      selected
        ? 'bg-[#054332] text-white shadow-sm'
        : 'text-[#065f46] hover:bg-emerald-100'
    }`;

  return (
    <div
      className="relative min-h-screen bg-[#021e15] text-slate-200 flex flex-col justify-center overflow-hidden"
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
    >
      <style>
        {`@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');`}
      </style>

      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundSize: '38px 38px',
          backgroundImage:
            'linear-gradient(to right,rgba(52,211,153,.035) 1px,transparent 1px),linear-gradient(to bottom,rgba(52,211,153,.035) 1px,transparent 1px)',
        }}
      />

      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 15% 35%,rgba(16,185,129,.14),transparent 60%),radial-gradient(circle at 85% 65%,rgba(52,211,153,.09),transparent 65%)',
        }}
      />

      <main className="relative z-10 w-full max-w-[1480px] mx-auto px-6 sm:px-10 lg:px-14 py-10 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-center">

          {/* LEFT SECTION */}
          <section className="lg:col-span-7 flex flex-col gap-7 xl:pr-4">

            <div className="flex items-center gap-4 flex-wrap">

              <div className="bg-white rounded-xl px-4 py-2 flex items-center gap-3 shadow-lg">
                <div className="flex flex-col">
                  <span className="text-emerald-950 font-black text-lg tracking-tight leading-none">
                    Hayleys
                  </span>

                  <span className="text-[#d81e05] font-extrabold text-[8px] tracking-[.22em] mt-1">
                    CONSUMER
                  </span>
                </div>

                <svg width="26" height="26" viewBox="0 0 32 32">
                  <circle cx="16" cy="6.5" r="3.2" fill="#E11D48" />
                  <circle cx="23.5" cy="11" r="3.2" fill="#F59E0B" />
                  <circle cx="23.5" cy="21" r="3.2" fill="#10B981" />
                  <circle cx="16" cy="25.5" r="3.2" fill="#0284C7" />
                  <circle cx="8.5" cy="21" r="3.2" fill="#6366F1" />
                  <circle cx="8.5" cy="11" r="3.2" fill="#EA580C" />
                  <circle cx="16" cy="16" r="2.2" fill="#047857" />
                </svg>
              </div>

              <div>
                <span className="inline-block bg-[#052b1f] border border-[#14563f] text-[#34d399] font-bold text-xs px-3 py-1 rounded-md">
                  StockPulse IMS
                </span>

                <p className="text-[10px] font-bold text-emerald-300/60 uppercase tracking-[.14em] mt-1.5">
                  Hayleys Consumer Supply Chain &amp; Distribution
                </p>
              </div>

            </div>

            <div>
              <span className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#052e20]/80 border border-[#124f3a] text-emerald-300 text-[11px] font-bold tracking-wider">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                ENTERPRISE LOGIN • SUPABASE AUTH &amp; RBAC
              </span>
            </div>

            <div className="space-y-4">
              <h1 className="text-3xl sm:text-4xl xl:text-[46px] font-extrabold text-white tracking-tight leading-[1.15]">
                Next-Generation
                <br />
                Inventory Intelligence &amp; AI
                <br />
                Demand Forecasting.
              </h1>

              <p className="text-emerald-100/75 text-sm sm:text-base leading-relaxed max-w-2xl">
                Empowering Hayleys PLC logistics hubs, island-wide FMCG distribution centers,
                and field POS fleets with real-time stock synchronization and predictive forecasting.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 max-w-2xl">
              {features.map((feature) => (
                <div
                  key={feature.title}
                  className="bg-[#062d20]/80 hover:bg-[#083526] border border-[#114837] hover:border-[#1d6b52] rounded-2xl p-4"
                >
                  <div className="text-2xl mb-3 text-emerald-300">
                    {feature.icon}
                  </div>

                  <h2 className="text-base font-bold text-white mb-2">
                    {feature.title}
                  </h2>

                  <p className="text-sm text-emerald-100/75 leading-relaxed">
                    {feature.description}
                  </p>
                </div>
              ))}
            </div>

          </section>

          {/* RIGHT SECTION - LOGIN FORM */}
          <section className="lg:col-span-5 flex justify-center">

            <div className="w-full max-w-[430px] rounded-[28px] border border-emerald-800/80 bg-[#f5fbf7]/95 shadow-[0_24px_60px_rgba(4,12,9,0.45)] p-5 sm:p-7 text-slate-900">

              <div className="flex items-center justify-between gap-3 mb-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.24em] text-emerald-700/75">
                    Welcome back
                  </p>

                  <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
                    Sign in
                  </h2>
                </div>

                <div className="rounded-full bg-emerald-100 p-3 text-emerald-700">
                  <Icon name="shield" size={20} />
                </div>
              </div>

              <div className="mb-6 flex rounded-full bg-emerald-50 p-1">
                <button
                  type="button"
                  className={tab(mode === 'signin')}
                  onClick={() => setMode('signin')}
                >
                  Sign In
                </button>

                <button
                  type="button"
                  className={tab(mode === 'signup')}
                  onClick={() => navigate('/signup')}
                >
                  Sign Up
                </button>
              </div>

              <form className="space-y-4" onSubmit={handleSubmit}>

                {/* EMAIL */}
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Corporate email
                  </span>

                  <div className={inputWrap}>
                    <span className="px-3 text-slate-400">
                      <Icon name="mail" size={18} />
                    </span>

                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="admin@hayleys.com"
                      autoComplete="username"
                      required
                      className="w-full bg-transparent px-2 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                    />
                  </div>
                </label>

                {/* PASSWORD */}
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-700">
                    Password
                  </span>

                  <div className={inputWrap}>
                    <span className="px-3 text-slate-400">
                      <Icon name="lock" size={18} />
                    </span>

                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter password"
                      autoComplete="current-password"
                      required
                      className="w-full bg-transparent px-2 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword((current) => !current)}
                      className="mr-3 text-slate-500 hover:text-slate-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      <Icon name={showPassword ? 'eyeOff' : 'eye'} size={18} />
                    </button>
                  </div>
                </label>

                <div className="flex items-center justify-between text-sm">
                  <label className="inline-flex items-center gap-2 text-slate-600">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    Remember me
                  </label>

                  <button
                    type="button"
                    className="font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    Forgot password?
                  </button>
                </div>

                {/* ERROR MESSAGE */}
                {notice && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 font-medium">
                    {notice}
                  </div>
                )}

                {/* SIGN IN BUTTON */}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#054332] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#0a5a43] disabled:cursor-not-allowed disabled:bg-[#1d4d40]"
                >
                  {loading ? 'Authenticating...' : 'Sign In'}

                  {!loading && <Icon name="arrow" size={18} />}
                </button>

              </form>

              <p className="mt-6 text-center text-sm text-slate-600">
                Need access for a new warehouse or field team?{' '}

                <button
                  type="button"
                  onClick={() => navigate('/user-roles')}
                  className="font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Contact IT admin
                </button>
              </p>

            </div>
          </section>

        </div>
      </main>
    </div>
  );
}
