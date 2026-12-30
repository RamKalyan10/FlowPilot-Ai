import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Activity, CheckSquare, ChevronDown, ChevronRight, Clock, ExternalLink, Loader2, Sparkles } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { useCopilotContext } from '@/hooks/useCopilotContext';
import { ApprovalsQueuePanel } from '@/pages/ApprovalsPage';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function ExecutionsPage({ defaultTab = 'runs' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedRunId = searchParams.get('runId');
  const statusFilter = searchParams.get('status') || '';
  const initialTab = searchParams.get('tab') === 'approvals' ? 'approvals' : defaultTab;
  const [activeTab, setActiveTab] = useState(initialTab);
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const { setResourceContext } = useCopilotContext();
  const [diagnosis, setDiagnosis] = useState(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [approvalComment, setApprovalComment] = useState('');
  const [expandedNodeRunId, setExpandedNodeRunId] = useState(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'approvals' || qTab === 'runs') setActiveTab(qTab);
    else if (defaultTab) setActiveTab(defaultTab);
  }, [searchParams, defaultTab]);

  useEffect(() => {
    setResourceContext({ currentRunId: selectedRunId || null });
  }, [selectedRunId, setResourceContext]);

  const { data: runsData } = useQuery({
    queryKey: ['runs', workspaceId, statusFilter],
    queryFn: () => apiRequest(`/runs${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`),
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

  const { data: expandedNodeData, isFetching: loadingNodeDetail } = useQuery({
    queryKey: ['run-node-detail', workspaceId, selectedRunId, expandedNodeRunId],
    queryFn: () => apiRequest(`/runs/${selectedRunId}/nodes/${expandedNodeRunId}`),
    enabled: Boolean(workspaceId && selectedRunId && expandedNodeRunId),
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
      const resolved = res?.diagnosis?.diagnosis && typeof res.diagnosis.diagnosis === 'object'
        ? res.diagnosis.diagnosis
        : res?.diagnosis;
      setDiagnosis(resolved || null);
    } finally {
      setDiagnosing(false);
    }
  }

  const runs = runsData?.runs || [];
  const selectedRun = detailData?.run;
  const nodeRuns = nodesData?.nodes || [];
  const pendingApprovalsCount = (approvalsData?.approvals || []).length;
  const pendingApproval = (approvalsData?.approvals || []).find((a) => a.run_id === selectedRun?.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
        <div>
          <span className="verity-section-pill">Operate &amp; Governance</span>
          <h1 className="mt-2.5 text-2xl font-medium tracking-[-0.03em] sm:text-3xl">Executions &amp; Approvals</h1>
          <p className="mt-1 text-sm text-muted-foreground">Inspect live workflow runs, diagnose failures, and review human-in-the-loop approvals</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 rounded-full border border-[var(--hairline)] bg-surface p-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('runs');
                setSearchParams(selectedRunId ? { runId: selectedRunId } : {});
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'runs'
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Executions
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('approvals');
                setSearchParams({ tab: 'approvals' });
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'approvals'
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              Approvals
              {pendingApprovalsCount > 0 && (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
          </div>

          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--hairline)] bg-surface px-3 py-1 font-mono text-[11px] text-muted-foreground">
            <span className="h-1.5 w-1.5 animate-pulse-subtle rounded-full bg-accent" />
            Live polling (4s)
          </span>
        </div>
      </div>

      {activeTab === 'approvals' ? (
        <ApprovalsQueuePanel
          onInspectRun={(runId) => {
            setActiveTab('runs');
            setSearchParams({ runId });
          }}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.35fr]">
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b pb-3.5">
            <CardTitle>Runs</CardTitle>
            <div className="flex flex-wrap items-center gap-1">
              {['', 'failed', 'waiting_approval', 'completed'].map((st) => (
                <button
                  key={st || 'all'}
                  type="button"
                  onClick={() => {
                    const next = {};
                    if (st) next.status = st;
                    if (selectedRunId) next.runId = selectedRunId;
                    setSearchParams(next);
                  }}
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] transition-colors ${
                    statusFilter === st
                      ? 'bg-accent/15 text-accent border border-accent/35'
                      : 'text-muted-foreground hover:bg-foreground/[0.05] border border-transparent'
                  }`}
                >
                  {st ? st.replace('_', ' ') : 'all'}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {runs.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-5 py-14 text-center">
                <Activity className="h-5 w-5 text-muted-foreground" />
                <p className="mt-3 text-sm text-muted-foreground">No executions recorded yet.</p>
              </div>
            ) : (
              runs.map((r) => {
                const selected = selectedRunId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setDiagnosis(null);
                      setSearchParams({ runId: r.id });
                    }}
                    className={`relative flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm transition-colors hover:bg-foreground/[0.03] ${
                      selected ? 'bg-foreground/[0.05]' : ''
                    }`}
                  >
                    {selected && <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[2px] bg-accent" />}
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">{r.workflow_name || r.workflow_id}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        v{r.workflow_version} · {r.trigger_type} · {r.execution_mode}
                      </div>
                    </div>
                    <Badge
                      dot
                      mono
                      variant={
                        r.status === 'completed'
                          ? 'success'
                          : r.status === 'failed'
                            ? 'destructive'
                            : r.status === 'waiting_approval'
                              ? 'warning'
                              : 'secondary'
                      }
                    >
                      {r.status}
                    </Badge>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b pb-3.5">
            <CardTitle>Run Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 p-5 text-sm">
            {!selectedRun ? (
              <p className="py-10 text-center text-muted-foreground">Select a run from the left to inspect its node timeline or approve pending actions.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold tracking-[-0.02em]">{selectedRun.workflow_name}</span>
                      <Badge mono variant="outline">
                        v{selectedRun.workflow_version} · {selectedRun.execution_mode}
                      </Badge>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">Run ID: {selectedRun.id}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedRun.workflow_id && (
                      <Link to={`/editor/${selectedRun.workflow_id}`}>
                        <Button size="sm" variant="outline" pill className="gap-1.5">
                          <ExternalLink className="h-3 w-3" />
                          Open Studio
                        </Button>
                      </Link>
                    )}
                    {['queued', 'running', 'waiting', 'waiting_approval'].includes(selectedRun.status) && (
                      <Button
                        size="sm"
                        variant="destructive"
                        pill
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
                      pill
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
                        pill
                        disabled={diagnosing}
                        className="gap-1.5"
                        onClick={() => handleDiagnose(selectedRun.id)}
                      >
                        {diagnosing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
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
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-400">
                    {selectedRun.error_summary}
                  </div>
                )}

                {diagnosis && (
                  <div className="rounded-xl border border-accent/25 bg-accent/[0.06] p-4 text-xs">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-accent">
                      <Sparkles className="h-3.5 w-3.5" />
                      AI Diagnosis{diagnosis.category ? ` (${diagnosis.category})` : ''}
                    </div>
                    <p className="mt-2 leading-relaxed text-foreground">
                      {diagnosis.root_cause_hypothesis || diagnosis.failure_summary || selectedRun.error_summary}
                    </p>
                    {diagnosis.recommended_action && (
                      <p className="mt-1.5 text-muted-foreground">Recommended: {diagnosis.recommended_action}</p>
                    )}
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="verity-eyebrow">Node Executions (Click to inspect I/O)</div>
                  {nodeRuns.map((nr, idx) => {
                    const isExpanded = expandedNodeRunId === nr.id;
                    const detail = isExpanded ? expandedNodeData : null;
                    return (
                      <div
                        key={nr.id}
                        className="rounded-lg border border-[var(--hairline)] bg-background/60 text-xs overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedNodeRunId(isExpanded ? null : nr.id)}
                          className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-white/[0.03]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5 text-accent shrink-0" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            )}
                            <span className="font-mono text-[10px] text-muted-foreground">0{idx + 1}</span>
                            <span className="font-medium text-foreground">{nr.node_id}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">({nr.node_type})</span>
                            {nr.attempt > 1 && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                attempt {nr.attempt}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5">
                            {nr.duration_ms != null && (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                                <Clock className="h-3 w-3 opacity-60" />
                                {nr.duration_ms}ms
                              </span>
                            )}
                            <Badge
                              dot
                              mono
                              variant={
                                nr.status === 'completed'
                                  ? 'success'
                                  : nr.status === 'failed'
                                    ? 'destructive'
                                    : nr.status === 'skipped'
                                      ? 'warning'
                                      : 'secondary'
                              }
                            >
                              {nr.status}
                            </Badge>
                          </div>
                        </button>
                        {isExpanded && (
                          <div className="border-t border-[var(--hairline)] bg-surface/50 p-3 space-y-2">
                            {nr.error_message && (
                              <div className="rounded border border-red-500/30 bg-red-500/10 p-2 font-mono text-[10.5px] text-red-300">
                                {nr.error_message}
                              </div>
                            )}
                            {loadingNodeDetail ? (
                              <p className="text-[11px] text-muted-foreground">Loading node I/O payload...</p>
                            ) : detail?.record ? (
                              <div className="grid gap-2 md:grid-cols-2">
                                <div>
                                  <div className="mb-1 font-mono text-[10px] uppercase text-muted-foreground">Input</div>
                                  <pre className="max-h-40 overflow-auto rounded border border-[var(--hairline)] bg-background/90 p-2 font-mono text-[10px]">
                                    {JSON.stringify(detail.record.input ?? {}, null, 2)}
                                  </pre>
                                </div>
                                <div>
                                  <div className="mb-1 font-mono text-[10px] uppercase text-muted-foreground">Output</div>
                                  <pre className="max-h-40 overflow-auto rounded border border-[var(--hairline)] bg-background/90 p-2 font-mono text-[10px]">
                                    {JSON.stringify(detail.record.output ?? detail.record.error ?? {}, null, 2)}
                                  </pre>
                                </div>
                              </div>
                            ) : (
                              <p className="text-[11px] text-muted-foreground">
                                {nr.status === 'skipped' ? 'Node was disabled/bypassed during execution.' : 'No extended payload recorded.'}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
      )}
    </div>
  );
}
