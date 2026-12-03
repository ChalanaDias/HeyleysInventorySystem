// frontend/src/components/Header.jsx
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import apiClient from '../api/apiClient';
import { clearAuthentication } from '../auth';
import { logout } from '../store/slices/authSlice';
import './Header.css';

function Header() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { user, activeHub, token } = useSelector((state) => state.auth);

  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const dropdownRef = useRef(null);

  async function fetchNotifications() {
    if (!token) return;
    try {
      const res = await apiClient.get('/api/v1/notifications');
      setNotifications(res.data?.items || []);
      setUnreadCount(Number(res.data?.unread_count || 0));
    } catch {
      // Fail quietly if offline
    }
  }

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 30000);
    return () => clearInterval(timer);
  }, [token]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSignOut() {
    if (window.confirm('Are you sure you want to sign out of Hayleys IMS?')) {
      clearAuthentication();
      dispatch(logout());
      navigate('/login', { replace: true });
    }
  }

  async function handleNotificationClick(item) {
    try {
      await apiClient.patch(`/api/v1/notifications/${item.notification_id}/read`);
      fetchNotifications();
    } catch {
      // ignore
    }
    setNotifOpen(false);
    if (item.link) navigate(item.link);
  }

  async function handleMarkAllRead() {
    try {
      await apiClient.patch('/api/v1/notifications/read-all');
      fetchNotifications();
    } catch {
      // ignore
    }
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate('/inventory');
  }

  return (
    <header className="app-header">
      <form className="header-search" onSubmit={handleSearchSubmit}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.3" />
          <path d="m16 16 4.2 4.2" />
        </svg>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search Hayleys IMS (Press Enter for Inventory)"
          aria-label="Search Hayleys IMS"
        />
      </form>

      <div className="header-actions">
        <div className="relative" ref={dropdownRef}>
          <button
            className="header-icon-button notification-button"
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              if (!notifOpen) fetchNotifications();
            }}
            aria-label={`Notifications, ${unreadCount} unread`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
            {unreadCount > 0 && (
              <span className="notification-count" aria-hidden="true">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#d5eadf] bg-white shadow-2xl overflow-hidden z-50">
              <div className="flex items-center justify-between border-b border-gray-100 bg-[#eef7f2] px-4 py-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#006241]">
                  Alerts &amp; Notifications ({unreadCount})
                </span>
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[11px] font-bold text-[#006241] hover:underline"
                >
                  Mark read
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                {notifications.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-gray-500">
                    No active alerts or notifications.
                  </p>
                ) : (
                  notifications.map((item) => (
                    <button
                      key={item.notification_id}
                      type="button"
                      onClick={() => handleNotificationClick(item)}
                      className={`w-full px-4 py-3 text-left transition hover:bg-[#f4faf7] ${
                        item.is_read ? 'opacity-65' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-bold ${
                            item.category === 'alert' ? 'text-red-700' : 'text-[#006241]'
                          }`}
                        >
                          {item.title}
                        </span>
                        {!item.is_read && (
                          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-gray-600 leading-snug">{item.message}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="header-user">
          <div className="header-user-details">
            <strong>{user?.fullName || 'Authorized User'}</strong>
            <span>{user?.role || 'Staff'}</span>
            <small>{activeHub?.name || 'Central Distribution Hub A'}</small>
          </div>

          <span className="header-avatar-placeholder" role="img" aria-label="User profile">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20a7 7 0 0 1 14 0" />
            </svg>
          </span>

          <button
            className="header-icon-button sign-out-button"
            type="button"
            aria-label="Sign out"
            onClick={handleSignOut}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 17l5-5-5-5M15 12H3M13 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}

export default Header;