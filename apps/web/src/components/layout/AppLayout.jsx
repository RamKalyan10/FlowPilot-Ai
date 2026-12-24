import { useEffect, useState } from 'react';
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
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { getFirebaseClientAuth } from '@/lib/firebase';
import { useAppStore } from '@/stores/useAppStore';
import { apiRequest } from '@/services/apiClient';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/ui/brand-mark';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Build',
    items: [
      { to: '/generate', label: 'AI Generator', icon: Sparkles },
      { to: '/workflows', label: 'My Workflows', icon: Workflow },
      { to: '/editor/new', label: 'Create Workflow', icon: PlusSquare },
      { to: '/templates', label: 'Templates', icon: LayoutTemplate },
    ],
  },
  {
    label: 'Operate',
    items: [
      { to: '/executions', label: 'Executions', icon: Activity },
      { to: '/approvals', label: 'Approvals', icon: CheckSquare },
      { to: '/integrations', label: 'Integrations', icon: Plug },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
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

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  async function handleLogout() {
    const auth = getFirebaseClientAuth();
    if (auth) await signOut(auth);
    navigate('/');
  }

  const isEditorRoute = location.pathname.startsWith('/editor');
  const activeNav = ALL_ITEMS.find((item) =>
    item.to === '/dashboard'
      ? location.pathname === '/dashboard'
      : item.to === '/editor/new'
        ? location.pathname.startsWith('/editor')
        : location.pathname.startsWith(item.to)
  );
  const pageTitle = isEditorRoute ? 'Visual Editor' : activeNav?.label || 'Workspace';

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b px-4">
        <Link to="/dashboard" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-md p-1 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {workspaces.length > 0 && (
        <div className="border-b px-3 py-3">
          <label htmlFor="workspace-switcher" className="verity-eyebrow mb-1.5 block px-1">
            Workspace
          </label>
          <select
            id="workspace-switcher"
            value={activeWorkspaceId || ''}
            onChange={(e) => setActiveWorkspaceId(e.target.value)}
            className="h-8 w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/20 focus-visible:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name} ({ws.role})
              </option>
            ))}
          </select>
        </div>
      )}

      <nav aria-label="Workspace navigation" className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="verity-eyebrow mb-1.5 px-2.5 text-[10px]">{group.label}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/dashboard'
                    ? location.pathname === '/dashboard'
                    : item.to === '/editor/new'
                      ? location.pathname.startsWith('/editor')
                      : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                      active
                        ? 'bg-foreground/[0.06] text-foreground'
                        : 'text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground'
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent"
                      />
                    )}
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-colors',
                        active ? 'text-accent' : 'text-muted-foreground group-hover:text-foreground'
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t p-3">
        <div className="mb-2 flex items-center gap-2.5 rounded-lg border border-[var(--hairline)] bg-background/50 px-2.5 py-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 font-mono text-[11px] font-medium uppercase text-accent">
            {(user?.email || 'U')[0]}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-foreground">
              {user?.displayName || user?.email?.split('@')[0] || 'Operator'}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">{user?.email || 'Signed in'}</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-1">
          <Button variant="ghost" size="sm" onClick={toggleTheme} className="flex-1 justify-start gap-2 text-xs" aria-label="Toggle theme">
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </Button>
          <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Log out" title="Log out" className="h-8 w-8">
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen bg-background text-foreground">
      {/* Shared subtle gradient flow behind all 11 workspace routes (extra subtle on Visual Editor) */}
      <AmbientGradientBackdrop variant={isEditorRoute ? 'subtle' : 'workspace'} fixed />

      {/* Desktop Sidebar */}
      <aside className="sticky top-0 z-20 hidden h-screen w-60 shrink-0 border-r bg-surface/92 backdrop-blur-md md:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r bg-surface shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/85 px-4 backdrop-blur-md md:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-[var(--hairline)] p-1.5 text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
              <span className="hidden font-mono uppercase tracking-[0.06em] sm:inline">FlowPilot</span>
              <ChevronRight className="hidden h-3 w-3 opacity-50 sm:inline" />
              <span className="truncate font-medium text-foreground">{pageTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link to="/generate" className="hidden sm:inline-flex">
              <Button variant="outline" size="sm" pill className="gap-1.5 text-xs">
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                Generate
              </Button>
            </Link>
            <Link to="/editor/new" className="hidden sm:inline-flex">
              <Button size="sm" pill className="text-xs">
                New Workflow
              </Button>
            </Link>
          </div>
        </header>

        <main className="flex-1 overflow-x-hidden">
          <div className={cn('mx-auto w-full', isEditorRoute ? 'p-3 md:p-4 max-w-full' : 'max-w-7xl px-4 py-6 md:px-8 md:py-8')}>
            {wsError && (
              <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                <span>Could not load workspaces: {wsErrObj?.message || 'API unreachable'}</span>
                <Button size="sm" variant="outline" pill onClick={() => refetchWs()}>
                  Retry
                </Button>
              </div>
            )}
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
