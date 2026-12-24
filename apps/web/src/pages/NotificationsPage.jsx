import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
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
      <div className="border-b pb-6">
        <span className="verity-section-pill">Activity Feed</span>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Notifications</h1>
        <p className="mt-1.5 text-[15px] text-muted-foreground">Execution alerts, approval requests, and workspace updates</p>
      </div>

      {notifications.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--hairline)] bg-foreground/[0.03] text-muted-foreground">
              <Bell className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-sm font-medium text-foreground">No notifications</h3>
            <p className="mt-1 max-w-xs text-xs text-muted-foreground">
              Alerts from runs and approvals will show up here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => (
            <Card key={n.id} hover>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? 'bg-muted-foreground/30' : 'bg-accent'}`}
                  />
                  <div>
                    <div className="font-medium text-foreground">{n.title}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{n.message}</div>
                  </div>
                </div>
                {!n.read_at && (
                  <Button size="sm" variant="outline" pill onClick={() => readMutation.mutate(n.id)}>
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
