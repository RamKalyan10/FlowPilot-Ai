import { useEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Sparkles,
  Workflow,
  PlusSquare,
  Plug,
  Activity,
  CheckSquare,
  LayoutTemplate,
  BarChart3,
  Bell,
  Settings,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { getFirebaseClientAuth } from '@/lib/firebase';
import { useAppStore } from '@/stores/useAppStore';
import { apiRequest } from '@/services/apiClient';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/generate', label: 'AI Workflow Generator', icon: Sparkles },
  { to: '/workflows', label: 'My Workflows', icon: Workflow },
  { to: '/editor/new', label: 'Create Workflow', icon: PlusSquare },
  { to: '/integrations', label: 'Integrations', icon: Plug },
  { to: '/executions', label: 'Execution History', icon: Activity },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare },
  { to: '/templates', label: 'Templates', icon: LayoutTemplate },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, activeWorkspaceId, setActiveWorkspaceId, theme, toggleTheme } = useAppStore();

  const {
    data: wsData,
    isLoading: wsLoading,
    isError: wsError,
    error: wsErrObj,
    refetch: refetchWs,
  } = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => apiRequest('/me/workspaces'),
    enabled: Boolean(user),
  });

  const workspaces = wsData?.workspaces || [];

  useEffect(() => {
    if (!wsLoading && !wsError && wsData) {
      if (workspaces.length > 0 && !activeWorkspaceId) {
        setActiveWorkspaceId(workspaces[0].id);
      } else if (workspaces.length === 0 && location.pathname !== '/onboarding') {
        navigate('/onboarding', { replace: true });
      }
    }
  }, [wsLoading, wsError, wsData, workspaces, activeWorkspaceId, setActiveWorkspaceId, navigate, location.pathname]);

  async function handleLogout() {
    const auth = getFirebaseClientAuth();
    if (auth) await signOut(auth);
    navigate('/');
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-60 flex-col border-r bg-card md:flex">
        <div className="flex h-14 items-center justify-between border-b px-4">
          <Link to="/dashboard" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              FP
            </span>
            <span>FlowPilot AI</span>
          </Link>
        </div>

        {workspaces.length > 0 && (
          <div className="border-b p-3">
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Workspace
            </label>
            <select
              value={activeWorkspaceId || ''}
              onChange={(e) => setActiveWorkspaceId(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.role})
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to || (item.to !== '/dashboard' && location.pathname.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center justify-between border-t p-3">
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <span className="truncate px-2 text-xs text-muted-foreground">{user?.email}</span>
          <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Log out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-7xl p-4 md:p-6">
          {wsError && (
            <div className="mb-4 flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <span>Could not load workspaces: {wsErrObj?.message || 'API unreachable'}</span>
              <Button size="sm" variant="outline" onClick={() => refetchWs()}>Retry</Button>
            </div>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
}
