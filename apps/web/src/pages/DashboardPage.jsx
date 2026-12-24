import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, CheckCircle2, Clock, Plus, ShieldAlert, Sparkles, Workflow } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function DashboardPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-metrics', workspaceId],
    queryFn: () => apiRequest('/dashboard/metrics'),
    enabled: Boolean(workspaceId),
  });

  const metrics = data?.metrics;

  const stats = [
    {
      label: 'Total Workflows',
      value: isLoading ? '—' : metrics?.totalWorkflows ?? 0,
      sub: `${metrics?.activeWorkflows ?? 0} active`,
      icon: Workflow,
      accent: true,
    },
    {
      label: 'Runs (30d)',
      value: isLoading ? '—' : metrics?.totalRuns ?? 0,
      sub: `${metrics?.failedRuns ?? 0} failed`,
      icon: Activity,
    },
    {
      label: 'Success Rate',
      value: isLoading
        ? '—'
        : metrics?.successRate !== null && metrics?.successRate !== undefined
          ? `${metrics.successRate}%`
          : 'No runs',
      sub: `Avg ${metrics?.avgDurationMs ? `${metrics.avgDurationMs}ms` : 'N/A'}`,
      icon: CheckCircle2,
    },
    {
      label: 'Pending Approvals',
      value: isLoading ? '—' : metrics?.pendingApprovals ?? 0,
      sub: 'Review queue',
      to: '/approvals',
      icon: ShieldAlert,
      highlight: (metrics?.pendingApprovals ?? 0) > 0,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <span className="verity-section-pill">Command Center</span>
          <h1 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Dashboard</h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">Live workspace execution and workflow overview</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/generate">
            <Button size="lg" className="gap-2 rounded-[10px]">
              <Sparkles className="h-4 w-4" />
              Generate with AI
            </Button>
          </Link>
          <Link to="/editor/new">
            <Button variant="outline" size="lg" className="gap-1.5 rounded-[10px]">
              <Plus className="h-4 w-4" />
              New Workflow
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error.message}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} hover className="p-6">
              <div className="flex items-center justify-between">
                <span className="verity-eyebrow">{stat.label}</span>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                    stat.highlight
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                      : stat.accent
                        ? 'border-accent/25 bg-accent/10 text-accent'
                        : 'border-[var(--hairline)] bg-foreground/[0.04] text-muted-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-5 text-[36px] font-medium leading-none tracking-[-0.035em] tabular-nums">
                {stat.value}
              </div>
              <div className="mt-3 text-[13.5px] text-muted-foreground">
                {stat.to ? (
                  <Link to={stat.to} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                    {stat.sub}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  stat.sub
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
            <div>
              <CardTitle>Recent Executions</CardTitle>
              <p className="mt-1 text-[13.5px] text-muted-foreground">Latest runs across this workspace</p>
            </div>
            <Link to="/executions" className="font-mono text-[11.5px] uppercase tracking-[0.06em] text-accent hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {!metrics?.recentRuns?.length ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--hairline)] bg-foreground/[0.04] text-muted-foreground">
                  <Activity className="h-5 w-5" />
                </span>
                <p className="mt-4 text-[15px] font-medium text-foreground">No executions recorded yet</p>
                <p className="mt-1.5 max-w-xs text-[13.5px] text-muted-foreground">
                  Run a workflow in test or live mode to inspect its timeline here.
                </p>
              </div>
            ) : (
              <div className="divide-y">
                {metrics.recentRuns.map((run) => (
                  <div
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-[14.5px] transition-colors hover:bg-foreground/[0.025]"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/executions?runId=${run.id}`}
                        className="truncate font-medium text-foreground hover:text-accent"
                      >
                        {run.workflow_name || run.workflow_id}
                      </Link>
                      <div className="mt-1 flex items-center gap-2 font-mono text-[11.5px] text-muted-foreground">
                        <span>{run.trigger_type}</span>
                        <span className="opacity-40">·</span>
                        <span>{run.execution_mode}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3.5">
                      {run.duration_ms != null && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                          <Clock className="h-3.5 w-3.5 opacity-60" />
                          {run.duration_ms}ms
                        </span>
                      )}
                      <Badge
                        dot
                        mono
                        variant={run.status === 'completed' ? 'success' : run.status === 'failed' ? 'destructive' : 'secondary'}
                      >
                        {run.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="border-b pb-4">
            <CardTitle>Quick Actions</CardTitle>
            <p className="mt-1 text-[13.5px] text-muted-foreground">Common automation paths</p>
          </CardHeader>
          <CardContent className="space-y-2.5 p-5">
            {[
              { to: '/generate', title: 'Describe with AI', desc: 'Generate a validated graph from plain English', icon: Sparkles },
              { to: '/templates', title: 'Start from Template', desc: 'Use built-in GitHub or Slack triage flows', icon: Workflow },
              { to: '/integrations', title: 'Connect Integrations', desc: 'Link OAuth apps with AES-256-GCM encryption', icon: CheckCircle2 },
              { to: '/approvals', title: 'Review Approvals', desc: 'Approve or reject paused external writes', icon: ShieldAlert },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="group flex items-start gap-3.5 rounded-xl border border-[var(--hairline)] bg-background/55 p-4 transition-colors hover:border-[var(--hairline-strong)] hover:bg-foreground/[0.04]"
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--hairline)] bg-surface text-accent">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium text-foreground transition-colors group-hover:text-accent">
                      {item.title}
                    </div>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">{item.desc}</p>
                  </div>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground opacity-50 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
