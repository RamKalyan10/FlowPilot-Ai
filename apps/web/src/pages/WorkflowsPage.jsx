import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Loader2, Trash2 } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function WorkflowsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['workflows', workspaceId, search],
    queryFn: () => apiRequest(`/workflows${search ? `?search=${encodeURIComponent(search)}` : ''}`),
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Workflows</h1>
          <p className="text-sm text-muted-foreground">Manage, version, and activate workspace workflows</p>
        </div>
        <div className="flex gap-2">
          <Link to="/generate"><Button variant="outline">AI Generator</Button></Link>
          <Link to="/editor/new"><Button>Create Workflow</Button></Link>
        </div>
      </div>

      <Input
        placeholder="Search workflows..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />

      {feedback && (
        <div
          className={`rounded-md border p-3 text-sm ${
            feedback.type === 'error'
              ? 'border-destructive/40 bg-destructive/10 text-destructive'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading workflows...
        </div>
      ) : workflows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No workflows yet. Create one manually or describe one in the AI Workflow Generator.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {workflows.map((wf) => {
            const busy = pendingId === wf.id;
            return (
              <Card key={wf.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Link to={`/editor/${wf.id}`} className="font-semibold hover:underline">
                        {wf.name}
                      </Link>
                      <Badge variant={wf.status === 'active' ? 'success' : wf.status === 'validated' ? 'default' : 'secondary'}>
                        {wf.status}
                      </Badge>
                      <span className="text-xs text-muted-foreground">v{wf.current_version}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{wf.description || wf.trigger_type}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link to={`/editor/${wf.id}`}>
                      <Button variant="outline" size="sm" disabled={busy}>Open Editor</Button>
                    </Link>
                    {wf.status === 'active' ? (
                      <Button
                        variant="secondary"
                        size="sm"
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
