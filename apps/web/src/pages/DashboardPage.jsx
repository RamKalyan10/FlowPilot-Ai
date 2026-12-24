import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Live workspace execution and workflow overview</p>
        </div>
        <div className="flex gap-2">
          <Link to="/generate">
            <Button>Generate with AI</Button>
          </Link>
          <Link to="/editor/new">
            <Button variant="outline">New Workflow</Button>
          </Link>
        </div>
      </div>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error.message}</div>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total Workflows</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{isLoading ? '—' : metrics?.totalWorkflows ?? 0}</div>
            <p className="text-xs text-muted-foreground">{metrics?.activeWorkflows ?? 0} active</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Runs (30d)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{isLoading ? '—' : metrics?.totalRuns ?? 0}</div>
            <p className="text-xs text-muted-foreground">{metrics?.failedRuns ?? 0} failed</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Success Rate</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? '—' : metrics?.successRate !== null && metrics?.successRate !== undefined ? `${metrics.successRate}%` : 'No runs'}
            </div>
            <p className="text-xs text-muted-foreground">
              Avg duration: {metrics?.avgDurationMs ? `${metrics.avgDurationMs}ms` : 'N/A'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Pending Approvals</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{isLoading ? '—' : metrics?.pendingApprovals ?? 0}</div>
            <Link to="/approvals" className="text-xs text-primary hover:underline">
              Review queue
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Executions</CardTitle>
        </CardHeader>
        <CardContent>
          {!metrics?.recentRuns?.length ? (
            <p className="text-sm text-muted-foreground">No workflow executions recorded yet.</p>
          ) : (
            <div className="divide-y">
              {metrics.recentRuns.map((run) => (
                <div key={run.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <Link to={`/executions?runId=${run.id}`} className="font-medium hover:underline">
                      {run.workflow_name || run.workflow_id}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {run.trigger_type} · {run.execution_mode}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {run.duration_ms != null && <span className="text-xs text-muted-foreground">{run.duration_ms}ms</span>}
                    <Badge variant={run.status === 'completed' ? 'success' : run.status === 'failed' ? 'destructive' : 'secondary'}>
                      {run.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
