import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function NotificationsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['notifications', workspaceId],
    queryFn: () => apiRequest('/dashboard/notifications'),
    enabled: Boolean(workspaceId),
  });

  const readMutation = useMutation({
    mutationFn: (id) => apiRequest(`/dashboard/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', workspaceId] }),
  });

  const notifications = data?.notifications || [];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
      {notifications.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No notifications.</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <Card key={n.id}>
              <CardContent className="flex items-center justify-between p-4 text-sm">
                <div>
                  <div className="font-medium">{n.title}</div>
                  <div className="text-xs text-muted-foreground">{n.message}</div>
                </div>
                {!n.read_at && (
                  <Button size="sm" variant="outline" onClick={() => readMutation.mutate(n.id)}>
                    Mark read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
