import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, Plus, Search, Sparkles, Trash2, Workflow } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function WorkflowsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const statusFilter = searchParams.get('status') || '';
  const [feedback, setFeedback] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['workflows', workspaceId, search, statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (statusFilter) qs.set('status', statusFilter);
      const q = qs.toString();
      return apiRequest(`/workflows${q ? `?${q}` : ''}`);
    },
    enabled: Boolean(workspaceId),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, action }) => {
      setPendingId(id);
      return apiRequest(`/workflows/${id}/${action}`, { method: 'POST' });
    },
    onSuccess: (_res, vars) => {
      setFeedback({ type: 'success', text: `Workflow ${vars.action === 'activate' ? 'activated' : 'paused'}.` });
      queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setPendingId(null),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => {
      setPendingId(id);
      return apiRequest(`/workflows/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Workflow deleted.' });
      queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-metrics', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setPendingId(null),
  });

  function handleDelete(wf) {
    if (window.confirm(`Delete workflow "${wf.name}"?`)) {
      deleteMutation.mutate(wf.id);
    }
  }

  const workflows = data?.workflows || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <span className="verity-section-pill">Automation Library</span>
          <h1 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">My Workflows</h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">Manage, version, and activate workspace workflows</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/generate">
            <Button variant="outline" pill className="gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              AI Generator
            </Button>
          </Link>
          <Link to="/editor/new">
            <Button pill className="gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              Create Workflow
            </Button>
          </Link>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search workflows..."
          aria-label="Search workflows"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-500/30 bg-red-500/10 text-red-400'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Loading workflows...
        </div>
      ) : workflows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--hairline)] bg-foreground/[0.03] text-muted-foreground">
              <Workflow className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-sm font-medium text-foreground">No workflows yet</h3>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Create one manually in the visual editor or describe an automation in the AI Workflow Generator.
            </p>
            <div className="mt-5 flex gap-2">
              <Link to="/generate">
                <Button size="sm" pill>Generate with AI</Button>
              </Link>
              <Link to="/editor/new">
                <Button size="sm" variant="outline" pill>Open Editor</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {workflows.map((wf) => {
            const busy = pendingId === wf.id;
            return (
              <Card key={wf.id} hover>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link to={`/editor/${wf.id}`} className="text-[15px] font-medium tracking-[-0.015em] hover:text-accent transition-colors">
                        {wf.name}
                      </Link>
                      <Badge
                        dot
                        mono
                        variant={wf.status === 'active' ? 'success' : wf.status === 'validated' ? 'default' : 'secondary'}
                      >
                        {wf.status}
                      </Badge>
                      <span className="font-mono text-[11px] text-muted-foreground">v{wf.current_version}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{wf.description || wf.trigger_type}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/editor/${wf.id}`}>
                      <Button variant="outline" size="sm" pill disabled={busy}>Open Editor</Button>
                    </Link>
                    {wf.status === 'active' ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        pill
                        disabled={busy}
                        className="gap-1.5"
                        onClick={() => toggleMutation.mutate({ id: wf.id, action: 'pause' })}
                      >
                        {busy && toggleMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Pause
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        pill
                        disabled={busy}
                        className="gap-1.5"
                        onClick={() => toggleMutation.mutate({ id: wf.id, action: 'activate' })}
                      >
                        {busy && toggleMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Activate
                      </Button>
                    )}
                    <Button
                      variant="destructive"
                      size="sm"
                      pill
                      disabled={busy}
                      className="gap-1.5"
                      onClick={() => handleDelete(wf)}
                      aria-label={`Delete ${wf.name}`}
                    >
                      {busy && deleteMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
