import { Routes, Route, Navigate } from 'react-router-dom';

import Header from './components/Header.jsx';
import NavBar from './components/NavBar.jsx';

import Login from './pages/login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Inventory from './pages/Inventory.jsx';
import Returns from './pages/Returns.jsx';
import POSOrderEntry from './pages/POSOrderEntry.jsx';
import UserRoles from './pages/UserROles.jsx';

// Reuse the existing fixed header and navigation on the app pages.
function AppLayout({ children }) {
  return (
    <div className="flex w-full min-h-screen bg-[#f4f8f5]">
      <NavBar />
      <main className="flex-1 ml-[228px] max-[700px]:ml-[64px] min-w-0">
        <Routes>
          <Route path="/" element={<Navigate to="/inventory" replace />} />
          <Route path="/inventory" element={<Inventory />} />
        </Routes>
      </main>
    </div>
  )
}

export default App;