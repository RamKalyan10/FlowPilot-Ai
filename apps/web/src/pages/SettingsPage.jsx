import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Moon, Sun, UserPlus } from 'lucide-react';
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
    <div className="space-y-8">
      <div className="border-b pb-6">
        <span className="verity-section-pill">Configuration</span>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Settings</h1>
        <p className="mt-1.5 text-[15px] text-muted-foreground">Manage workspace details, appearance, and team roles</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="border-b pb-4">
            <CardTitle>Workspace</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-5">
            <div>
              <label htmlFor="settings-ws-name" className="mb-1.5 block text-xs font-medium text-foreground-secondary">
                Workspace Name
              </label>
              <Input id="settings-ws-name" value={wsName} onChange={(e) => setWsName(e.target.value)} />
            </div>
            <div className="space-y-2 rounded-xl border border-[var(--hairline)] bg-background/50 p-3.5 text-xs">
              <div className="verity-eyebrow text-[10.5px]">Approval Policies (Pause before executing)</div>
              {[
                { key: 'write', label: 'Require approval for Write actions (Drive, Sheets, GitHub issues)' },
                { key: 'external_communication', label: 'Require approval for External Communications (Gmail, Slack, Discord)' },
                { key: 'high_impact_http', label: 'Require approval for HTTP requests' },
              ].map((item) => (
                <label key={item.key} className="flex items-center gap-2.5 text-muted-foreground">
                  <input
                    type="checkbox"
                    className="accent-[hsl(var(--accent))]"
                    checked={Boolean(approvalPolicy[item.key])}
                    onChange={(e) => setApprovalPolicy((p) => ({ ...p, [item.key]: e.target.checked }))}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
            <Button size="sm" pill disabled={updateWs.isPending} onClick={() => updateWs.mutate()}>
              {updateWs.isPending ? 'Saving...' : 'Save Workspace'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b pb-4">
            <CardTitle>Appearance & Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-5 text-sm">
            <div className="rounded-lg border border-[var(--hairline)] bg-background/60 px-3.5 py-2.5">
              <div className="verity-eyebrow text-[10px]">Signed in as</div>
              <div className="mt-0.5 font-medium text-foreground">{user?.email}</div>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-foreground">Theme</div>
                <div className="text-xs text-muted-foreground capitalize">{theme} mode active</div>
              </div>
              <Button size="sm" variant="outline" pill onClick={toggleTheme} className="gap-1.5">
                {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                Toggle Light/Dark
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="border-b pb-4">
          <CardTitle>Members & Roles</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 p-5">
          <form onSubmit={(e) => inviteMember.mutate(e)} className="flex flex-wrap gap-2">
            <Input
              type="email"
              aria-label="Invite user email"
              placeholder="Invite existing user by email..."
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="max-w-sm"
              required
            />
            <Button type="submit" size="sm" pill className="gap-1.5">
              <UserPlus className="h-3.5 w-3.5" />
              Add Editor
            </Button>
          </form>

          <div className="divide-y rounded-xl border border-[var(--hairline)]">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span className="text-foreground">{m.email}</span>
                <Badge variant="secondary" mono>{m.role}</Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
