import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function ExecutionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedRunId = searchParams.get('runId');
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [diagnosis, setDiagnosis] = useState(null);
  const queryClient = useQueryClient();

  const { data: runsData } = useQuery({
    queryKey: ['runs', workspaceId],
    queryFn: () => apiRequest('/runs'),
    enabled: Boolean(workspaceId),
    refetchInterval: 4000,
  });

  const { data: detailData } = useQuery({
    queryKey: ['run-detail', workspaceId, selectedRunId],
    queryFn: () => apiRequest(`/runs/${selectedRunId}`),
    enabled: Boolean(workspaceId && selectedRunId),
    refetchInterval: 3000,
  });

  const { data: nodesData } = useQuery({
    queryKey: ['run-nodes', workspaceId, selectedRunId],
    queryFn: () => apiRequest(`/runs/${selectedRunId}/nodes`),
    enabled: Boolean(workspaceId && selectedRunId),
    refetchInterval: 3000,
  });

  const cancelMutation = useMutation({
    mutationFn: (runId) => apiRequest(`/runs/${runId}/cancel`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] }),
  });

  const retryMutation = useMutation({
    mutationFn: (runId) => apiRequest(`/runs/${runId}/retry`, { method: 'POST' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] });
      if (res?.run?.id) setSearchParams({ runId: res.run.id });
    },
  });

  async function handleDiagnose(runId) {
    const res = await apiRequest(`/runs/${runId}/diagnose`, { method: 'POST' });
    setDiagnosis(res.diagnosis);
  }

  const runs = runsData?.runs || [];
  const selectedRun = detailData?.run;
  const nodeRuns = nodesData?.nodes || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Execution History</h1>
        <p className="text-sm text-muted-foreground">Inspect workflow runs, node-level outputs, and AI failure diagnostics</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader><CardTitle>Runs</CardTitle></CardHeader>
          <CardContent className="divide-y p-0">
            {runs.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">No executions recorded yet.</p>
            ) : (
              runs.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setDiagnosis(null);
                    setSearchParams({ runId: r.id });
                  }}
                  className={`flex w-full items-center justify-between p-4 text-left text-sm hover:bg-muted/50 ${
                    selectedRunId === r.id ? 'bg-muted/70' : ''
                  }`}
                >
                  <div>
                    <div className="font-medium">{r.workflow_name || r.workflow_id}</div>
                    <div className="text-xs text-muted-foreground">
                      v{r.workflow_version} · {r.trigger_type} · {r.execution_mode}
                    </div>
                  </div>
                  <Badge variant={r.status === 'completed' ? 'success' : r.status === 'failed' ? 'destructive' : 'secondary'}>
                    {r.status}
                  </Badge>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Run Details</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            {!selectedRun ? (
              <p className="text-muted-foreground">Select a run to inspect its node timeline.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{selectedRun.workflow_name}</div>
                    <div className="text-xs text-muted-foreground">Run ID: {selectedRun.id}</div>
                  </div>
                  <div className="flex gap-2">
                    {['queued', 'running', 'waiting', 'waiting_approval'].includes(selectedRun.status) && (
                      <Button size="sm" variant="destructive" onClick={() => cancelMutation.mutate(selectedRun.id)}>
                        Cancel
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => retryMutation.mutate(selectedRun.id)}>
                      Retry
                    </Button>
                    {selectedRun.status === 'failed' && (
                      <Button size="sm" onClick={() => handleDiagnose(selectedRun.id)}>
                        Diagnose with AI
                      </Button>
                    )}
                  </div>
                </div>

                {selectedRun.error_summary && (
                  <div className="rounded border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                    {selectedRun.error_summary}
                  </div>
                )}

                {diagnosis && (
                  <div className="rounded border bg-muted/40 p-3 text-xs">
                    <div className="font-semibold">AI Diagnosis ({diagnosis.category})</div>
                    <p className="mt-1">{diagnosis.root_cause_hypothesis}</p>
                    <p className="mt-1 text-muted-foreground">Recommended: {diagnosis.recommended_action}</p>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase text-muted-foreground">Node Executions</div>
                  {nodeRuns.map((nr) => (
                    <div key={nr.id} className="flex items-center justify-between rounded border px-3 py-2 text-xs">
                      <div>
                        <span className="font-medium">{nr.node_id}</span>
                        <span className="ml-2 text-muted-foreground">({nr.node_type})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {nr.duration_ms != null && <span className="text-muted-foreground">{nr.duration_ms}ms</span>}
                        <Badge variant={nr.status === 'completed' ? 'success' : nr.status === 'failed' ? 'destructive' : 'secondary'}>
                          {nr.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
