// frontend/src/components/Header.jsx
import { useSelector, useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { logout } from '../store/slices/authSlice'
import './Header.css'
import { useNavigate } from 'react-router-dom'
import { clearAuthentication } from '../auth'

function Header() {
  const navigate = useNavigate()

  function handleSignOut() {
    if (window.confirm('Are you sure you want to sign out of Hayleys IMS?')) {
      clearAuthentication()
      navigate('/login', { replace: true })
    }
  }

  return (
    <header className="app-header">
      <label className="header-search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.3" />
          <path d="m16 16 4.2 4.2" />
        </svg>
        <input type="search" placeholder="Search Hayleys IMS" aria-label="Search Hayleys IMS" />
      </label>

      <div className="header-actions">
        <button
          className="header-icon-button notification-button"
          type="button"
          aria-label="Notifications, 3 unread"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          </svg>
          <span className="notification-count" aria-hidden="true">3</span>
        </button>

        {/* Dynamic user details from Redux store */}
        <div className="header-user">
          <div className="header-user-details">
            <strong>{user?.fullName || 'Stephanie Fernando'}</strong>
            <span>{user?.role || 'System Admin'}</span>
            <small>{activeHub?.name || 'All Facilities (Global)'}</small>
          </div>

          <span className="header-avatar-placeholder" role="img" aria-label="User profile image placeholder">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20a7 7 0 0 1 14 0" />
            </svg>
          </span>

          {/* Sign-out affordance shown beside the account details on larger screens.
              Connect an authentication action here when sign-out behavior is implemented. */}
          <button className="header-icon-button sign-out-button" type="button" aria-label="Sign out" onClick={handleSignOut}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 17l5-5-5-5M15 12H3M13 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  )
}

export default Header