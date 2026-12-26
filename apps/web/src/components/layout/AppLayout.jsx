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
  Search,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { getFirebaseClientAuth } from '@/lib/firebase';
import { useAppStore } from '@/stores/useAppStore';
import { useCopilotStore } from '@/stores/useCopilotStore';
import { apiRequest, logoutBackendSession } from '@/services/apiClient';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/ui/brand-mark';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';
import { CopilotContextProvider } from '@/features/copilot/CopilotContextProvider';
import { CopilotLauncher } from '@/components/copilot/CopilotLauncher';
import { CopilotPanel } from '@/components/copilot/CopilotPanel';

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
      { to: '/generate', matchPrefixes: ['/generate', '/templates'], label: 'AI & Templates', icon: Sparkles },
      { to: '/workflows', label: 'My Workflows', icon: Workflow },
      { to: '/editor/new', matchPrefixes: ['/editor'], label: 'Create Workflow', icon: PlusSquare },
    ],
  },
  {
    label: 'Operate',
    items: [
      { to: '/executions', matchPrefixes: ['/executions', '/approvals'], label: 'Runs & Approvals', icon: Activity },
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
    await logoutBackendSession();
    const auth = getFirebaseClientAuth();
    if (auth) await signOut(auth);
    navigate('/');
  }

  const isEditorRoute = location.pathname.startsWith('/editor');
  const activeNav = ALL_ITEMS.find((item) =>
    item.to === '/dashboard'
      ? location.pathname === '/dashboard'
      : item.matchPrefixes
        ? item.matchPrefixes.some((p) => location.pathname.startsWith(p))
        : location.pathname.startsWith(item.to)
  );
  const pageTitle = isEditorRoute ? 'Visual Editor' : activeNav?.label || 'Workspace';

  const renderSidebarContent = ({ isCollapsed = false, isMobile = false } = {}) => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          'flex h-12 items-center border-b px-3',
          isCollapsed ? 'justify-center' : 'justify-between'
        )}
      >
        {!isCollapsed && (
          <Link
            to="/#hero"
            title="Go to FlowPilot Home"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark />
          </Link>
        )}

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg border border-transparent p-1.5 text-muted-foreground transition-colors hover:border-[var(--hairline)] hover:bg-foreground/[0.06] hover:text-foreground"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
      </div>

      {isMobile && workspaces.length > 0 && (
        <div className="border-b px-3 py-2.5 sm:hidden">
          <label htmlFor="workspace-switcher-mobile" className="verity-eyebrow mb-1 block px-1 text-[10px]">
            Workspace
          </label>
          <select
            id="workspace-switcher-mobile"
            value={activeWorkspaceId || ''}
            onChange={(e) => setActiveWorkspaceId(e.target.value)}
            className="h-8 w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 px-2.5 text-xs font-medium text-foreground"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name} ({ws.role})
              </option>
            ))}
          </select>
        </div>
      )}

      <nav aria-label="Workspace navigation" className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {!isCollapsed && (
              <div className="verity-eyebrow mb-1.5 px-2.5 text-[10px]">{group.label}</div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/dashboard'
                    ? location.pathname === '/dashboard'
                    : item.matchPrefixes
                      ? item.matchPrefixes.some((p) => location.pathname.startsWith(p))
                      : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    title={isCollapsed ? item.label : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group relative flex items-center rounded-lg py-2 text-[13px] font-medium transition-colors',
                      isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5',
                      active
                        ? 'fp-nav-active text-foreground'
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
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t p-2.5">
        <div
          className={cn(
            'mb-2 flex items-center rounded-lg border border-[var(--hairline)] bg-background/50 py-2',
            isCollapsed ? 'justify-center px-1' : 'gap-2.5 px-2.5'
          )}
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 font-mono text-[11px] font-medium uppercase text-accent">
            {(user?.email || 'U')[0]}
          </div>
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-foreground">
                {user?.displayName || user?.email?.split('@')[0] || 'Operator'}
              </div>
              <div className="truncate text-[11px] text-muted-foreground">{user?.email || 'Signed in'}</div>
            </div>
          )}
        </div>
        <div className={cn('flex items-center gap-1', isCollapsed ? 'flex-col' : 'justify-between')}>
          <Button
            variant="ghost"
            size={isCollapsed ? 'icon' : 'sm'}
            onClick={toggleTheme}
            className={isCollapsed ? 'h-8 w-8' : 'flex-1 justify-start gap-2 text-xs'}
            aria-label="Toggle theme"
            title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {!isCollapsed && <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>}
          </Button>
          <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Log out" title="Log out" className="h-8 w-8">
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <CopilotContextProvider>
      <div className="relative flex min-h-screen bg-background text-foreground">
        {/* Shared subtle gradient flow behind all 11 workspace routes (extra subtle on Visual Editor) */}
        <AmbientGradientBackdrop variant={isEditorRoute ? 'subtle' : 'workspace'} fixed />

        {/* Desktop Sidebar */}
        <aside
          className={cn(
            'sticky top-0 z-20 hidden h-screen shrink-0 border-r bg-surface/92 backdrop-blur-md transition-[width] duration-200 md:block',
            sidebarCollapsed ? 'w-14' : 'w-56'
          )}
        >
          {renderSidebarContent({ isCollapsed: sidebarCollapsed })}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 h-full w-64 border-r bg-surface shadow-2xl">
              {renderSidebarContent({ isCollapsed: false, isMobile: true })}
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          {/* Sticky Top Bar */}
          <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b bg-background/85 px-4 backdrop-blur-md md:px-5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-[var(--hairline)] p-1.5 text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground md:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                <Link
                  to="/#hero"
                  className="hidden font-mono uppercase tracking-[0.06em] transition-colors hover:text-accent sm:inline"
                >
                  FlowPilot
                </Link>
                {workspaces.length > 0 && (
                  <>
                    <ChevronRight className="hidden h-3 w-3 opacity-50 sm:inline" />
                    <select
                      id="workspace-switcher"
                      aria-label="Active workspace"
                      value={activeWorkspaceId || ''}
                      onChange={(e) => setActiveWorkspaceId(e.target.value)}
                      className="hidden h-7 max-w-[175px] truncate rounded-full border border-[var(--hairline-strong)] bg-surface/90 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-accent/50 focus-visible:border-accent focus-visible:outline-none sm:inline-block"
                    >
                      {workspaces.map((ws) => (
                        <option key={ws.id} value={ws.id}>
                          {ws.name} ({ws.role})
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <ChevronRight className="hidden h-3 w-3 opacity-50 sm:inline" />
                <span className="truncate font-medium text-foreground">{pageTitle}</span>
              </div>
            </div>

            <div className="hidden flex-1 justify-center px-4 md:flex">
              <button
                type="button"
                onClick={() => useCopilotStore.getState().setOpen(true)}
                className="flex h-9 w-full max-w-md items-center justify-between gap-2 rounded-full border border-[var(--hairline)] bg-surface/80 px-3.5 text-xs text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">Search workflows, runs, integrations...</span>
                </span>
                <kbd className="rounded border border-[var(--hairline)] bg-background/80 px-1.5 py-0.5 font-mono text-[10px]">
                  Ctrl + K
                </kbd>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Link
                to="/notifications"
                aria-label="Notifications"
                className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[var(--hairline)] bg-surface/80 text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
              >
                <Bell className="h-3.5 w-3.5" />
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />
              </Link>
              <Link to="/generate" className="hidden sm:inline-flex">
                <Button variant="outline" size="sm" pill className="gap-1.5 border-accent/35 bg-accent/10 text-xs text-foreground hover:bg-accent/20">
                  <Sparkles className="h-3.5 w-3.5 text-accent" />
                  Generate
                </Button>
              </Link>
              <Link to="/editor/new" className="hidden sm:inline-flex">
                <Button size="sm" pill className="gap-1 text-xs">
                  + New Workflow
                </Button>
              </Link>
              <Link
                to="/settings"
                title={user?.email || 'Account'}
                className="hidden h-8 w-8 items-center justify-center rounded-full border border-accent/30 bg-accent/15 font-mono text-xs font-medium uppercase text-accent sm:flex"
              >
                {(user?.email || 'U')[0]}
              </Link>
            </div>
          </header>

          <main className="flex-1 overflow-x-hidden">
            <div className={cn('w-full max-w-full', isEditorRoute ? 'p-2.5 md:p-3.5' : 'px-3.5 py-4 md:px-5 md:py-5')}>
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

        <CopilotPanel />
        <CopilotLauncher />
      </div>
    </CopilotContextProvider>
  );
}
