import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, ShieldAlert } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function ApprovalsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [comments, setComments] = useState({});
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['approvals', workspaceId],
    queryFn: () => apiRequest('/approvals'),
    enabled: Boolean(workspaceId),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, decision, comment }) =>
      apiRequest(`/approvals/${id}/${decision}`, { method: 'POST', body: { comment } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['approvals', workspaceId] }),
  });

  const approvals = data?.approvals || [];

  return (
    <div className="space-y-6">
      <div className="border-b pb-6">
        <span className="verity-section-pill">Human-in-the-Loop</span>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Approval Center</h1>
        <p className="mt-1.5 text-[15px] text-muted-foreground">Review and approve or reject paused workflow actions</p>
      </div>

      {isLoading ? (
        <div className="py-10 text-sm text-muted-foreground">Loading approvals...</div>
      ) : approvals.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--hairline)] bg-foreground/[0.03] text-muted-foreground">
              <CheckSquare className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-sm font-medium text-foreground">All clear</h3>
            <p className="mt-1 max-w-xs text-xs text-muted-foreground">
              No approval requests are currently waiting for review.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {approvals.map((a) => (
            <Card key={a.id} hover>
              <CardHeader className="flex flex-wrap flex-row items-start justify-between gap-3 pb-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-500">
                    <ShieldAlert className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle className="text-[15px]">
                      {a.workflow_name || a.workflow_id} — <span className="font-mono text-xs text-accent">{a.node_id}</span>
                    </CardTitle>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      Risk: {a.risk_category} · Run {a.run_id}
                    </p>
                  </div>
                </div>
                <Badge dot mono variant={a.status === 'pending' ? 'warning' : a.status === 'approved' ? 'success' : 'destructive'}>
                  {a.status}
                </Badge>
              </CardHeader>
              {a.status === 'pending' && (
                <CardContent className="flex flex-wrap items-center gap-2 border-t pt-4">
                  <Input
                    aria-label="Review comment"
                    placeholder="Optional review comment..."
                    value={comments[a.id] || ''}
                    onChange={(e) => setComments((c) => ({ ...c, [a.id]: e.target.value }))}
                    className="max-w-sm"
                  />
                  <Button
                    size="sm"
                    pill
                    onClick={() => actionMutation.mutate({ id: a.id, decision: 'approve', comment: comments[a.id] })}
                  >
                    Approve & Resume
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    pill
                    onClick={() => actionMutation.mutate({ id: a.id, decision: 'reject', comment: comments[a.id] })}
                  >
                    Reject
                  </Button>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
