import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthProvider";

/**
 * A page only the owner opens (proman_users.pronari): anyone else goes to the Paneli.
 * It sits inside ProtectedRoute, so the profile has loaded by the time it renders.
 */
export default function OwnerOnly({ children }) {
  const { isOwner } = useAuth();
  return isOwner ? children : <Navigate to="/" replace />;
}
