import { Navigate, Outlet } from 'react-router-dom';
import { useAppStore } from '@/stores/useAppStore';

export function ProtectedRoute() {
  const { user, authLoading } = useAppStore();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  return <Outlet />;
}
