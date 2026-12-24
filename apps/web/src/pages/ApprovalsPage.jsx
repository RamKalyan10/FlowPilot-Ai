import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Approval Center</h1>
        <p className="text-sm text-muted-foreground">Review and approve or reject paused workflow actions</p>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading approvals...</div>
      ) : approvals.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No approval requests.</CardContent></Card>
      ) : (
        <div className="space-y-3">
          {approvals.map((a) => (
            <Card key={a.id}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle>{a.workflow_name || a.workflow_id} — Node `{a.node_id}`</CardTitle>
                  <p className="text-xs text-muted-foreground">Risk category: {a.risk_category} · Run {a.run_id}</p>
                </div>
                <Badge variant={a.status === 'pending' ? 'warning' : a.status === 'approved' ? 'success' : 'destructive'}>
                  {a.status}
                </Badge>
              </CardHeader>
              {a.status === 'pending' && (
                <CardContent className="flex flex-wrap items-center gap-2">
                  <Input
                    placeholder="Optional review comment..."
                    value={comments[a.id] || ''}
                    onChange={(e) => setComments((c) => ({ ...c, [a.id]: e.target.value }))}
                    className="max-w-sm"
                  />
                  <Button
                    size="sm"
                    onClick={() => actionMutation.mutate({ id: a.id, decision: 'approve', comment: comments[a.id] })}
                  >
                    Approve & Resume
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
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
