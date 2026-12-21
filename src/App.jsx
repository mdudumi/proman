import { Routes, Route, Navigate } from "react-router-dom";
import AppLayout from "./layout/AppLayout.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import OwnerOnly from "./auth/OwnerOnly.jsx";
import KategoriaAdmin from "./pages/KategoriaAdmin.jsx";
import Login from "./pages/Login.jsx";
import Paneli from "./pages/Paneli.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Produktet from "./pages/Produktet.jsx";
import Bleresit from "./pages/Bleresit.jsx";
import Vitet from "./pages/Vitet.jsx";
import PerTeDhene from "./pages/PerTeDhene.jsx";
import DitorReport from "./components/DitorReport";
import OperationalReports from "./components/OperationalReports";

// The pages, as the sidebar lists them (layout/navigation.js).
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
        <Route path="/" element={<Paneli />} />
        <Route path="/regjistrimet" element={<Dashboard />} />
        <Route path="/vitet" element={<Vitet />} />
        <Route path="/produktet" element={<Produktet />} />
        <Route path="/bleresit" element={<Bleresit />} />
        <Route path="/raportet/bilanci" element={<DitorReport />} />
        {/* A key each, so every report starts with its own dates */}
        <Route path="/raportet/faturat" element={<OperationalReports key="daily" view="daily" />} />
        <Route path="/raportet/gjendja" element={<OperationalReports key="stock" view="stock" />} />
        {/* The owner's own notebook, apart from everything else; anyone else goes to the Paneli */}
        <Route
          path="/per-te-dhene"
          element={
            <OwnerOnly>
              <PerTeDhene />
            </OwnerOnly>
          }
        />
        <Route path="/admin/kategoria" element={<KategoriaAdmin />} />

        {/* The old addresses, so bookmarks still work */}
        <Route path="/dashboard" element={<Navigate to="/regjistrimet" replace />} />
        <Route path="/ditor-report" element={<Navigate to="/raportet/bilanci" replace />} />
        {/* Llogaritë became the Blerësit/Shitësit page */}
        <Route path="/raportet/llogarite" element={<Navigate to="/bleresit" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
