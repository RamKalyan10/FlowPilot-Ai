import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function SettingsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const { user, theme, toggleTheme } = useAppStore();
  const [wsName, setWsName] = useState('');
  const [approvalPolicy, setApprovalPolicy] = useState({
    write: true,
    external_communication: true,
    destructive: true,
    high_impact_http: true,
  });
  const [inviteEmail, setInviteEmail] = useState('');
  const queryClient = useQueryClient();

  const { data: wsData } = useQuery({
    queryKey: ['workspace-detail', workspaceId],
    queryFn: () => apiRequest(`/workspaces/${workspaceId}`),
    enabled: Boolean(workspaceId),
  });

  const { data: membersData } = useQuery({
    queryKey: ['workspace-members', workspaceId],
    queryFn: () => apiRequest(`/workspaces/${workspaceId}/members`),
    enabled: Boolean(workspaceId),
  });

  useEffect(() => {
    if (wsData?.workspace?.name) setWsName(wsData.workspace.name);
    if (wsData?.workspace?.settings_json?.approvalPolicy) {
      setApprovalPolicy((prev) => ({ ...prev, ...wsData.workspace.settings_json.approvalPolicy }));
    }
  }, [wsData]);

  const updateWs = useMutation({
    mutationFn: () =>
      apiRequest(`/workspaces/${workspaceId}`, {
        method: 'PATCH',
        body: {
          name: wsName,
          settings: { ...(wsData?.workspace?.settings_json || {}), approvalPolicy },
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-detail', workspaceId] });
    },
  });

  const inviteMember = useMutation({
    mutationFn: (e) => {
      e.preventDefault();
      return apiRequest(`/workspaces/${workspaceId}/members`, {
        method: 'POST',
        body: { email: inviteEmail, role: 'editor' },
      });
    },
    onSuccess: () => {
      setInviteEmail('');
      queryClient.invalidateQueries({ queryKey: ['workspace-members', workspaceId] });
    },
  });

  const members = membersData?.members || [];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Workspace</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Workspace Name</label>
              <Input value={wsName} onChange={(e) => setWsName(e.target.value)} />
            </div>
            <div className="space-y-1.5 pt-1 text-xs">
              <div className="font-medium">Approval Policies (Pause before executing)</div>
              {[
                { key: 'write', label: 'Require approval for Write actions (Drive, Sheets, GitHub issues)' },
                { key: 'external_communication', label: 'Require approval for External Communications (Gmail, Slack, Discord)' },
                { key: 'high_impact_http', label: 'Require approval for HTTP requests' },
              ].map((item) => (
                <label key={item.key} className="flex items-center gap-2 text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={Boolean(approvalPolicy[item.key])}
                    onChange={(e) => setApprovalPolicy((p) => ({ ...p, [item.key]: e.target.checked }))}
                  />
                  {item.label}
                </label>
              ))}
            </div>
            <Button size="sm" onClick={() => updateWs.mutate()}>
              {updateWs.isPending ? 'Saving...' : 'Save Workspace'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Appearance & Profile</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>Signed in as: <span className="font-medium">{user?.email}</span></div>
            <div className="flex items-center gap-3">
              <span>Theme: {theme}</span>
              <Button size="sm" variant="outline" onClick={toggleTheme}>Toggle Light/Dark</Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Members & Roles</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={(e) => inviteMember.mutate(e)} className="flex gap-2">
            <Input
              type="email"
              placeholder="Invite existing user by email..."
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="max-w-sm"
              required
            />
            <Button type="submit" size="sm">Add Editor</Button>
          </form>

          <div className="divide-y">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2 text-sm">
                <span>{m.email}</span>
                <Badge variant="secondary">{m.role}</Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
