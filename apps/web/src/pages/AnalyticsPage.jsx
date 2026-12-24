import { useQuery } from '@tanstack/react-query';
import { Activity, CheckCircle2, Clock } from 'lucide-react';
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

  const total = m?.totalRuns ?? 0;
  const completed = m?.completedRuns ?? 0;
  const failed = m?.failedRuns ?? 0;
  const completedPct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const failedPct = total > 0 ? Math.round((failed / total) * 100) : 0;

  return (
    <div className="space-y-8">
      <div className="border-b pb-6">
        <span className="verity-section-pill">Telemetry</span>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Analytics</h1>
        <p className="mt-1.5 text-[15px] text-muted-foreground">Operational metrics derived from persisted TiDB execution records</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card hover className="p-5">
          <div className="flex items-center justify-between">
            <span className="verity-eyebrow">30-Day Execution Volume</span>
            <Activity className="h-4 w-4 text-accent" />
          </div>
          <div className="mt-4 text-3xl font-semibold tracking-[-0.03em] tabular-nums">{total}</div>
          <p className="mt-1 text-xs text-muted-foreground">Total runs in last 30 days</p>
        </Card>
        <Card hover className="p-5">
          <div className="flex items-center justify-between">
            <span className="verity-eyebrow">Completed vs Failed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-4 text-3xl font-semibold tracking-[-0.03em] tabular-nums">
            {completed} <span className="text-lg font-normal text-muted-foreground">/ {failed}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{total > 0 ? `${completedPct}% completion ratio` : 'No runs yet'}</p>
        </Card>
        <Card hover className="p-5">
          <div className="flex items-center justify-between">
            <span className="verity-eyebrow">Average Runtime</span>
            <Clock className="h-4 w-4 text-accent" />
          </div>
          <div className="mt-4 text-3xl font-semibold tracking-[-0.03em] tabular-nums">
            {m?.avgDurationMs ? `${m.avgDurationMs} ms` : 'N/A'}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">End-to-end execution latency</p>
        </Card>
      </div>

      <Card>
        <CardHeader className="border-b pb-4">
          <CardTitle>Run Outcome Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-5">
          <div className="h-3 w-full overflow-hidden rounded-full bg-foreground/[0.06] flex">
            {completedPct > 0 && (
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${completedPct}%` }} />
            )}
            {failedPct > 0 && (
              <div className="h-full bg-red-500 transition-all" style={{ width: `${failedPct}%` }} />
            )}
          </div>
          <div className="flex flex-wrap gap-6 font-mono text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Completed ({completedPct}%)
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              Failed ({failedPct}%)
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
