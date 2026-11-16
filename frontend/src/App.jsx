import { Routes, Route, Navigate } from 'react-router-dom';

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
          <AppLayout>
            <Dashboard />
          </AppLayout>
        }
      />

      <Route
        path="/inventory"
        element={
          <AppLayout>
            <Inventory />
          </AppLayout>
        }
      />

      <Route
        path="/ai-forecast"
        element={
          <AppLayout>
            <AiForecast />
          </AppLayout>
        }
      />

      <Route
        path="/purchase-orders"
        element={
          <AppLayout>
            <PurchaseOrder />
          </AppLayout>
        }
      />

      <Route
        path="/returns"
        element={
          <AppLayout>
            <Returns />
          </AppLayout>
        }
      />

      <Route
        path="/pos-order-entry"
        element={
          <AppLayout>
            <POSOrderEntry />
          </AppLayout>
        }
      />

      <Route
        path="/user-roles"
        element={
          <AppLayout>
            <UserRoles />
          </AppLayout>
        }
      />

      <Route
        path="/settings"
        element={
          <AppLayout>
            <Settings />
          </AppLayout>
        }
      />

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default App;