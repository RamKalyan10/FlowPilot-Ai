import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Copy, Folder, Loader2, Plus, Search, Sparkles, Star, Trash2, Workflow } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';

export function WorkflowsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const statusFilter = searchParams.get('status') || '';
  const [folderFilter, setFolderFilter] = useState('all');
  const [feedback, setFeedback] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['workflows', workspaceId, search, statusFilter === 'favorites' ? '' : statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (statusFilter && statusFilter !== 'favorites') qs.set('status', statusFilter);
      const q = qs.toString();
      return apiRequest(`/workflows${q ? `?${q}` : ''}`);
    },
    enabled: Boolean(workspaceId),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id) => {
      setPendingId(id);
      return apiRequest(`/workflows/${id}/duplicate`, { method: 'POST' });
    },
    onSuccess: (res) => {
      setFeedback({ type: 'success', text: `Duplicated workflow as "${res?.workflow?.name || 'Copy'}".` });
      queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setPendingId(null),
  });

  const favoriteMutation = useMutation({
    mutationFn: ({ id, isFavorite }) =>
      apiRequest(`/workflows/${id}/favorite`, { method: 'PATCH', body: { isFavorite } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] }),
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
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

  const rawWorkflows = data?.workflows || [];
  const folders = useMemo(
    () => [...new Set(rawWorkflows.map((w) => w.folder || 'General'))].sort(),
    [rawWorkflows]
  );
  const workflows = useMemo(
    () =>
      rawWorkflows.filter((w) => {
        if (statusFilter === 'favorites' && !w.is_favorite) return false;
        if (folderFilter !== 'all' && (w.folder || 'General') !== folderFilter) return false;
        return true;
      }),
    [rawWorkflows, statusFilter, folderFilter]
  );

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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ['', 'All'],
            ['active', 'Active'],
            ['validated', 'Validated'],
            ['draft', 'Draft'],
            ['paused', 'Paused'],
            ['favorites', 'Favorites'],
          ].map(([key, label]) => (
            <button
              key={key || 'all'}
              type="button"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                if (key) next.set('status', key);
                else next.delete('status');
                setSearchParams(next);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === key
                  ? 'border-accent/45 bg-accent/15 text-accent'
                  : 'border-[var(--hairline)] bg-surface/60 text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search workflows..."
              aria-label="Search workflows"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          {folders.length > 0 && (
            <Select
              aria-label="Filter by folder"
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              className="h-9 w-40 text-xs"
            >
              <option value="all">All Folders</option>
              {folders.map((f) => (
                <option key={f} value={f}>
                  Folder: {f}
                </option>
              ))}
            </Select>
          )}
        </div>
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
                      <button
                        type="button"
                        aria-label={wf.is_favorite ? `Unfavorite ${wf.name}` : `Favorite ${wf.name}`}
                        onClick={() => favoriteMutation.mutate({ id: wf.id, isFavorite: !wf.is_favorite })}
                        className={`rounded-md p-1 transition-colors ${
                          wf.is_favorite ? 'text-amber-400 hover:bg-amber-500/10' : 'text-muted-foreground/50 hover:text-amber-300'
                        }`}
                      >
                        <Star className={`h-4 w-4 ${wf.is_favorite ? 'fill-current' : ''}`} />
                      </button>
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
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Draft v{wf.current_version}
                        {wf.published_version ? ` · Live v${wf.published_version}` : ''}
                      </span>
                      {wf.folder && wf.folder !== 'General' && (
                        <Badge variant="outline" className="gap-1 text-[10px]">
                          <Folder className="h-2.5 w-2.5" />
                          {wf.folder}
                        </Badge>
                      )}
                      {Array.isArray(wf.tags_json) &&
                        wf.tags_json.slice(0, 3).map((tag) => (
                          <Badge key={tag} variant="secondary" className="text-[10px]">
                            #{tag}
                          </Badge>
                        ))}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{wf.description || wf.trigger_type}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/editor/${wf.id}`}>
                      <Button variant="outline" size="sm" pill disabled={busy}>Open Editor</Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="sm"
                      pill
                      disabled={busy}
                      className="gap-1.5"
                      onClick={() => duplicateMutation.mutate(wf.id)}
                    >
                      <Copy className="h-3 w-3" />
                      Duplicate
                    </Button>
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
