import { Routes, Route, Navigate } from "react-router-dom";
import AppLayout from "./layout/AppLayout.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import KategoriaAdmin from "./pages/KategoriaAdmin.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Produktet from "./pages/Produktet.jsx";
import Vitet from "./pages/Vitet.jsx";
import DitorReport from "./components/DitorReport";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/produktet" element={<Produktet />} />
        <Route path="/vitet" element={<Vitet />} />
        <Route path="/admin/kategoria" element={<KategoriaAdmin />} />
        <Route path="/ditor-report" element={<DitorReport />} />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
