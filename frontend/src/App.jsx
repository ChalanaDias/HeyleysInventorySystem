import Header from './components/Header.jsx'
import { Routes, Route, Navigate } from 'react-router-dom'
import NavBar from './components/NavBar.jsx'
import Inventory from './pages/Inventory.jsx'

import Header from './components/Header.jsx';
import NavBar from './components/NavBar.jsx';
import Login from './pages/login.jsx';
import SignUp from './pages/SignUp.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Inventory from './pages/Inventory.jsx';
import AiForecast from './pages/AiForecast.jsx';
import Returns from './pages/Returns.jsx';
import PurchaseOrder from './pages/PurchaseOrder.jsx';
import POSOrderEntry from './pages/POSOrderEntry.jsx';
import UserRoles from './pages/UserROles.jsx';
import Settings from './pages/Settings.jsx';
import { isAuthenticated } from './auth.js';

function ProtectedRoute({ children }) {
  return isAuthenticated() ? children : <Navigate to="/login" replace />;
}

function AppLayout({ children }) {
  return (
    <div className="flex w-full min-h-screen bg-[#f4f8f5]">
      <Header />
      <NavBar />

      <main className="app-main flex-1 ml-[260px] max-[700px]:ml-[64px] min-w-0 min-[1600px]:ml-[325px]">
        {children}
      </main>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<SignUp />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Dashboard />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/inventory"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Inventory />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/ai-forecast"
        element={
          <ProtectedRoute>
            <AppLayout>
              <AiForecast />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/purchase-orders"
        element={
          <ProtectedRoute>
            <AppLayout>
              <PurchaseOrder />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/returns"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Returns />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/pos-order-entry"
        element={
          <ProtectedRoute>
            <AppLayout>
              <POSOrderEntry />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/user-roles"
        element={
          <ProtectedRoute>
            <AppLayout>
              <UserRoles />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Settings />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App
