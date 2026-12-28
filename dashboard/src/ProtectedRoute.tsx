import { Spinner } from "@heroui/react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="app-shell relative flex min-h-screen flex-col items-center justify-center gap-4">
        <div className="relative z-10 flex flex-col items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-black/5 bg-white/85 p-2.5 shadow-glass dark:border-white/10 dark:bg-white/5">
            <img src="/app-icon.png" alt="EndProtocol" className="h-full w-full object-contain" />
          </div>
          <Spinner size="sm" color="primary" label="正在验证会话…" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <Outlet />;
}
