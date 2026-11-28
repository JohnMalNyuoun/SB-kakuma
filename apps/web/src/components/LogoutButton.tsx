import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";

export function LogoutButton({
  onLoggedOut
}: {
  onLoggedOut?: () => void;
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    onLoggedOut?.();
    navigate("/login", { replace: true });
  }

  return (
    <button
      className="button button--secondary nav-logout"
      onClick={handleLogout}
      type="button"
    >
      Log out
    </button>
  );
}
