import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { GitCompare, History, RotateCcw, X } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function VersionHistoryDrawer({ open, onClose, workflowId, currentVersion, publishedVersion, onRestored }) {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const queryClient = useQueryClient();
  const [compareVersion, setCompareVersion] = useState(null);

  const { data: versionsData, isLoading } = useQuery({
    queryKey: ['workflow-versions', workspaceId, workflowId],
    queryFn: () => apiRequest(`/workflows/${workflowId}/versions`),
    enabled: open && Boolean(workspaceId && workflowId && workflowId !== 'new'),
  });

  const { data: diffData, isFetching: loadingDiff } = useQuery({
    queryKey: ['workflow-version-diff', workspaceId, workflowId, compareVersion, currentVersion],
    queryFn: () =>
      apiRequest(`/workflows/${workflowId}/versions/${compareVersion}/diff?compareTo=${currentVersion || 1}`),
    enabled: open && Boolean(compareVersion && workflowId && workflowId !== 'new'),
  });

  const restoreMutation = useMutation({
    mutationFn: (version) => apiRequest(`/workflows/${workflowId}/versions/${version}/restore`, { method: 'POST' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['workflow-versions', workspaceId, workflowId] });
      queryClient.invalidateQueries({ queryKey: ['workflow', workspaceId, workflowId] });
      if (res?.workflow && onRestored) onRestored(res.workflow);
      onClose();
    },
  });

  if (!open) return null;

  const versions = versionsData?.versions || [];
  const diff = diffData?.diff;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[var(--hairline-strong)] bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--hairline)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-accent" />
            <div>
              <h2 className="text-sm font-semibold">Version History &amp; Diff</h2>
              <p className="text-[11px] text-muted-foreground">
                Current Draft v{currentVersion || 1}
                {publishedVersion ? ` • Live Published v${publishedVersion}` : ' • Not yet published'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {workflowId === 'new' ? (
            <p className="rounded-lg border border-[var(--hairline)] bg-surface/60 p-4 text-xs text-muted-foreground">
              Save this workflow first to inspect version history and restore checkpoints.
            </p>
          ) : isLoading ? (
            <p className="text-xs text-muted-foreground">Loading version history...</p>
          ) : versions.length === 0 ? (
            <p className="text-xs text-muted-foreground">No saved versions found yet.</p>
          ) : (
            <div className="space-y-2">
              {versions.map((v) => {
                const verNum = Number(v.version);
                const isCurrent = verNum === Number(currentVersion);
                const isPublished = publishedVersion && verNum === Number(publishedVersion);
                const isCompared = compareVersion === verNum;
                return (
                  <div
                    key={v.id || verNum}
                    className={`rounded-xl border p-3 transition-colors ${
                      isCompared ? 'border-accent/50 bg-accent/5' : 'border-[var(--hairline)] bg-surface/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">v{verNum}</span>
                        {isCurrent && <Badge variant="accent">Current Draft</Badge>}
                        {isPublished && <Badge variant="success">Published Live</Badge>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!isCurrent && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setCompareVersion(isCompared ? null : verNum)}
                          >
                            <GitCompare className="h-3 w-3" />
                            {isCompared ? 'Hide Diff' : 'Compare'}
                          </Button>
                        )}
                        {!isCurrent && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={restoreMutation.isPending}
                            onClick={() => restoreMutation.mutate(verNum)}
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restore
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs text-foreground">{v.change_summary || 'Workflow version checkpoint'}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {v.created_at ? new Date(v.created_at).toLocaleString() : '—'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {compareVersion && (
            <div className="rounded-xl border border-[var(--hairline-strong)] bg-surface/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold">
                  Changes from v{compareVersion} to Current v{currentVersion}
                </h3>
                {loadingDiff && <span className="font-mono text-[10px] text-muted-foreground">Calculating...</span>}
              </div>
              {diff && !diff.hasChanges ? (
                <p className="text-xs text-muted-foreground">Identical graph and settings.</p>
              ) : diff ? (
                <div className="space-y-2 text-[11px]">
                  {diff.addedNodes?.length > 0 && (
                    <div>
                      <p className="font-medium text-emerald-400">Added Nodes ({diff.addedNodes.length})</p>
                      <ul className="mt-1 list-disc pl-4 font-mono text-[10px]">
                        {diff.addedNodes.map((n) => (
                          <li key={n.id}>
                            + {n.label} ({n.type})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {diff.removedNodes?.length > 0 && (
                    <div>
                      <p className="font-medium text-red-400">Removed Nodes ({diff.removedNodes.length})</p>
                      <ul className="mt-1 list-disc pl-4 font-mono text-[10px]">
                        {diff.removedNodes.map((n) => (
                          <li key={n.id}>
                            - {n.label} ({n.type})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {diff.modifiedNodes?.length > 0 && (
                    <div>
                      <p className="font-medium text-amber-300">Modified Nodes ({diff.modifiedNodes.length})</p>
                      <ul className="mt-1 list-disc pl-4 font-mono text-[10px]">
                        {diff.modifiedNodes.map((n) => (
                          <li key={n.id}>
                            ~ {n.label} [{n.changedFields.join(', ')}]
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(diff.addedEdges?.length > 0 || diff.removedEdges?.length > 0) && (
                    <p className="text-muted-foreground font-mono text-[10px]">
                      Edges: +{diff.addedEdges?.length || 0} / -{diff.removedEdges?.length || 0}
                    </p>
                  )}
                  {diff.settingsChanged && <p className="text-sky-300">Workflow settings updated</p>}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
