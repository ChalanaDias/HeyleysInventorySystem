// frontend/src/components/NavBar.jsx
import { NavLink, useNavigate } from 'react-router-dom'
import { useSelector, useDispatch } from 'react-redux'
import { hasPermission } from '../utils/permissions'
import { logout } from '../store/slices/authSlice'
import hayleysLogo from './icon/Hayleys_Logo.jpg'

// Map each navigation item to its required granular permission(s)
const operationsLinks = [
  { to: '/dashboard', label: 'Dashboard', icon: '▦', permission: 'dashboard:view' },
  { to: '/pos-order-entry', label: 'POS Order Entry', icon: '▤', permission: ['sales_order:view', 'sales_order:create'] },
  { to: '/ai-forecast', label: 'AI Forecast', icon: '✣', badge: 'PREDICT', permission: 'forecast:view' },
  { to: '/inventory', label: 'Inventory (SKU List)', icon: '▱', permission: 'inventory:view' },
  { to: '/purchase-orders', label: 'Purchase Orders', icon: '▧', permission: 'po:view' },
  { to: '/returns', label: 'Returns', icon: '↶', badge: 'RMA', permission: ['returns:view', 'returns:create', 'returns:manage'] },
  { to: '/user-roles', label: 'User Roles', icon: '♙', permission: ['user:view', 'user:manage', 'role:manage'] },
]

function NavBar() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { user, activeHub } = useSelector((state) => state.auth)

  // Only keep navigation links that the logged-in user has permission to view
  const allowedLinks = operationsLinks.filter((link) =>
    hasPermission(user, link.permission)
  )

  // Determine the default home route based on the user's first allowed module
  const homePath = allowedLinks.length > 0 ? allowedLinks[0].to : '/login'

  const handleSignOut = () => {
    dispatch(logout())
    navigate('/login')
  }

  return (
    <aside className="sidebar" id="main-navigation">
      {/* Brand link directs the user to their first permitted page */}
      <NavLink className="brand" to={homePath} aria-label="Hayleys Consumer home">
        <img className="brand-logo" src={hayleysLogo} alt="Hayleys Consumer" />
      </NavLink>

      <p className="nav-section-title">Operations &amp; Supply Chain</p>
      <nav className="nav-links" aria-label="Main navigation">
        {allowedLinks.map(({ to, label, icon, badge }) => (
          <NavLink
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            key={to}
            to={to}
          >
            <span className="nav-icon" aria-hidden="true">{icon}</span>
            <span className="nav-label">{label}</span>
            {badge && <span className={`nav-badge${badge === 'RMA' ? ' badge-rma' : ''}`}>{badge}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="facility-card">
          <span className="facility-icon" aria-hidden="true">⌂</span>
          <div>
            <span className="facility-label">Hayleys Advantis Hub</span>
            <strong>{activeHub?.name || 'Central Distribution Hub'}</strong>
          </div>
        </div>

        {/* Hide Settings link unless user has settings:view or settings:manage permission */}
        {hasPermission(user, ['settings:view', 'settings:manage']) && (
          <NavLink
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            to="/settings"
          >
            <span className="nav-icon" aria-hidden="true">⚙</span>
            <span className="nav-label">Settings</span>
          </NavLink>
        )}

        <div
          className="sign-out"
          role="button"
          tabIndex={0}
          onClick={handleSignOut}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handleSignOut()
          }}
          style={{ cursor: 'pointer' }}
        >
          <span className="nav-icon" aria-hidden="true">↪</span>
          <span>Sign Out / Switch</span>
        </div>
      </div>
    </aside>
  )
}

export default NavBar