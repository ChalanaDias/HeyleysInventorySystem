import { Routes, Route, Navigate } from 'react-router-dom';

import Header from './components/Header.jsx';
import NavBar from './components/NavBar.jsx';

import Login from './pages/login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Inventory from './pages/Inventory.jsx';
import AiForecast from './pages/AiForecast.jsx';
import Returns from './pages/Returns.jsx';
import POSOrderEntry from './pages/POSOrderEntry.jsx';
import UserRoles from './pages/UserROles.jsx';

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

      {/* Dashboard page */}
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

      {/* Inventory page */}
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

      {/* Returns and RMA tickets page */}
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

      {/* POS Order Entry page */}
      <Route
        path="/pos-order-entry"
        element={
          <AppLayout>
            <POSOrderEntry />
          </AppLayout>
        }
      />

      {/* User Roles page */}
      <Route
        path="/user-roles"
        element={
          <AppLayout>
            <UserRoles />
          </AppLayout>
        }
      />

      {/* Redirect unknown URLs to the login page. */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;