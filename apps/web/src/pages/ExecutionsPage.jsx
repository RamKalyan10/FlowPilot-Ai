import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function ExecutionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedRunId = searchParams.get('runId');
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [diagnosis, setDiagnosis] = useState(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [approvalComment, setApprovalComment] = useState('');
  const queryClient = useQueryClient();

  const { data: runsData } = useQuery({
    queryKey: ['runs', workspaceId],
    queryFn: () => apiRequest('/runs'),
    enabled: Boolean(workspaceId),
    refetchInterval: 4000,
  });

  const { data: approvalsData } = useQuery({
    queryKey: ['approvals', workspaceId, 'pending'],
    queryFn: () => apiRequest('/approvals?status=pending'),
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

  const approvalMutation = useMutation({
    mutationFn: ({ id, decision }) =>
      apiRequest(`/approvals/${id}/${decision}`, { method: 'POST', body: { comment: approvalComment } }),
    onSuccess: () => {
      setApprovalComment('');
      queryClient.invalidateQueries({ queryKey: ['approvals', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['run-detail', workspaceId, selectedRunId] });
    },
  });

  async function handleDiagnose(runId) {
    setDiagnosing(true);
    try {
      const res = await apiRequest(`/runs/${runId}/diagnose`, { method: 'POST' });
      setDiagnosis(res.diagnosis);
    } finally {
      setDiagnosing(false);
    }
  }

  const runs = runsData?.runs || [];
  const selectedRun = detailData?.run;
  const nodeRuns = nodesData?.nodes || [];
  const pendingApproval = (approvalsData?.approvals || []).find((a) => a.run_id === selectedRun?.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Execution History</h1>
        <p className="text-sm text-muted-foreground">Inspect workflow runs, approve paused actions, and view AI diagnostics</p>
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
                  <Badge variant={r.status === 'completed' ? 'success' : r.status === 'failed' ? 'destructive' : r.status === 'waiting_approval' ? 'warning' : 'secondary'}>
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
              <p className="text-muted-foreground">Select a run to inspect its node timeline or approve pending actions.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{selectedRun.workflow_name}</div>
                    <div className="text-xs text-muted-foreground">Run ID: {selectedRun.id}</div>
                  </div>
                  <div className="flex gap-2">
                    {['queued', 'running', 'waiting', 'waiting_approval'].includes(selectedRun.status) && (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={cancelMutation.isPending}
                        className="gap-1.5"
                        onClick={() => cancelMutation.mutate(selectedRun.id)}
                      >
                        {cancelMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Cancel
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={retryMutation.isPending}
                      className="gap-1.5"
                      onClick={() => retryMutation.mutate(selectedRun.id)}
                    >
                      {retryMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Retry
                    </Button>
                    {selectedRun.status === 'failed' && (
                      <Button
                        size="sm"
                        disabled={diagnosing}
                        className="gap-1.5"
                        onClick={() => handleDiagnose(selectedRun.id)}
                      >
                        {diagnosing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Diagnose with AI
                      </Button>
                    )}
                  </div>
                </div>

                {pendingApproval && (
                  <div className="space-y-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                    <div>
                      <div className="font-semibold text-amber-600 dark:text-amber-400">
                        Approval Required — Node `{pendingApproval.node_id}` ({pendingApproval.risk_category})
                      </div>
                      <p className="mt-0.5 text-muted-foreground">
                        Approve to resume execution of this node immediately, or reject to stop the run.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        placeholder="Optional comment..."
                        value={approvalComment}
                        onChange={(e) => setApprovalComment(e.target.value)}
                        className="h-8 max-w-xs text-xs"
                      />
                      <Button
                        size="sm"
                        disabled={approvalMutation.isPending}
                        className="gap-1.5"
                        onClick={() => approvalMutation.mutate({ id: pendingApproval.id, decision: 'approve' })}
                      >
                        {approvalMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Approve & Resume
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={approvalMutation.isPending}
                        onClick={() => approvalMutation.mutate({ id: pendingApproval.id, decision: 'reject' })}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                )}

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
