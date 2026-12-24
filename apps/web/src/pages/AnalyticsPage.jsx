import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';

export function AnalyticsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const { data } = useQuery({
    queryKey: ['dashboard-metrics', workspaceId],
    queryFn: () => apiRequest('/dashboard/metrics'),
    enabled: Boolean(workspaceId),
  });
  const m = data?.metrics;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">Operational metrics derived from persisted TiDB execution records</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-sm">30-Day Execution Volume</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{m?.totalRuns ?? 0}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">Completed vs Failed</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{m?.completedRuns ?? 0} / {m?.failedRuns ?? 0}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">Average Runtime</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{m?.avgDurationMs ? `${m.avgDurationMs} ms` : 'N/A'}</CardContent>
        </Card>
      </div>
    </div>
  );
}
