import { Navigate, Outlet } from 'react-router-dom';
import { useAppStore } from '@/stores/useAppStore';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';

export function ProtectedRoute() {
  const { user, authLoading } = useAppStore();

  if (authLoading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-background">
        <AmbientGradientBackdrop variant="subtle" fixed />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          <span className="verity-eyebrow">Loading workspace</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  return <Outlet />;
}
