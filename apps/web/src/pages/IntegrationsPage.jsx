import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function IntegrationsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [feedback, setFeedback] = useState(null);
  const [busyProvider, setBusyProvider] = useState(null);
  const queryClient = useQueryClient();

  const { data: catalogData } = useQuery({
    queryKey: ['integration-catalog'],
    queryFn: () => apiRequest('/integrations/catalog'),
  });

  const { data: connData } = useQuery({
    queryKey: ['integrations', workspaceId],
    queryFn: () => apiRequest('/integrations'),
    enabled: Boolean(workspaceId),
  });

  const disconnectMutation = useMutation({
    mutationFn: ({ id, provider }) => {
      setBusyProvider(provider);
      return apiRequest(`/integrations/${id}`, { method: 'DELETE' });
    },
    onSuccess: (_d, vars) => {
      setFeedback({ type: 'success', text: `Disconnected ${vars.provider}.` });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setBusyProvider(null),
  });

  const testMutation = useMutation({
    mutationFn: ({ id, provider }) => {
      setBusyProvider(provider);
      return apiRequest(`/integrations/${id}/test`, { method: 'POST' });
    },
    onSuccess: (res, vars) => {
      setFeedback({
        type: res.healthy ? 'success' : 'error',
        text: res.healthy
          ? `${vars.provider} health check passed (${res.message || 'ok'}).`
          : `${vars.provider} health check failed: ${res.message || 'unknown error'}`,
      });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setBusyProvider(null),
  });

  const restrictionMutation = useMutation({
    mutationFn: ({ id, provider, accessMode }) => {
      setBusyProvider(provider);
      return apiRequest(`/integrations/${id}/restrictions`, {
        method: 'PATCH',
        body: { accessMode },
      });
    },
    onSuccess: (_res, vars) => {
      setFeedback({ type: 'success', text: `Updated ${vars.provider} restriction to "${vars.accessMode}".` });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
    },
    onError: (err) => setFeedback({ type: 'error', text: err.message }),
    onSettled: () => setBusyProvider(null),
  });

  async function handleConnect(provider) {
    setFeedback(null);
    setBusyProvider(provider);
    try {
      const res = await apiRequest(`/integrations/${provider}/connect`, { method: 'POST', body: {} });
      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else if (res.connected) {
        setFeedback({ type: 'success', text: `Connected ${provider}.` });
        await queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyProvider(null);
    }
  }

  const providers = catalogData?.providers || [];
  const connected = connData?.integrations || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Integrations</h1>
        <p className="text-sm text-muted-foreground">
          Connect external services via OAuth 2.0 and configure read/write restrictions. Credentials are encrypted with AES-256-GCM on the backend.
        </p>
      </div>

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

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {providers.map((p) => {
          const activeConn = connected.find((c) => c.provider === p.provider);
          const isBusy = busyProvider === p.provider;
          return (
            <Card key={p.provider}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle>{p.name}</CardTitle>
                  {activeConn ? (
                    <Badge variant={activeConn.connection_status === 'connected' ? 'success' : 'destructive'}>
                      {activeConn.connection_status}
                    </Badge>
                  ) : !p.configured ? (
                    <Badge variant="secondary">not_configured</Badge>
                  ) : (
                    <Badge variant="outline">disconnected</Badge>
                  )}
                </div>
                <CardDescription>{p.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div>
                  <span className="font-medium">Actions:</span>{' '}
                  <span className="text-muted-foreground">{p.actions.length ? p.actions.join(', ') : 'Triggers only'}</span>
                </div>

                {activeConn && (
                  <div className="space-y-1">
                    <label className="block font-medium">Access Restriction</label>
                    <select
                      value={activeConn.access_mode || 'read_write'}
                      disabled={isBusy}
                      onChange={(e) =>
                        restrictionMutation.mutate({
                          id: activeConn.id,
                          provider: p.provider,
                          accessMode: e.target.value,
                        })
                      }
                      className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="read_write">Read & Write (Full Access)</option>
                      <option value="read_only">Read Only (Block Writes)</option>
                      <option value="disabled">Disabled (Pause All)</option>
                    </select>
                  </div>
                )}

                {!p.configured && (
                  <p className="rounded bg-muted p-2 text-[11px] text-muted-foreground">{p.setupInstructions}</p>
                )}

                <div className="flex gap-2 pt-1">
                  {activeConn ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        className="gap-1.5"
                        onClick={() => testMutation.mutate({ id: activeConn.id, provider: p.provider })}
                      >
                        {isBusy && testMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Test Health
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={isBusy}
                        onClick={() => disconnectMutation.mutate({ id: activeConn.id, provider: p.provider })}
                      >
                        Disconnect
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      disabled={isBusy || !p.configured || p.authType === 'hmac_secret'}
                      className="gap-1.5"
                      onClick={() => handleConnect(p.provider)}
                    >
                      {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {p.authType === 'hmac_secret' ? 'Configure in Workflow' : 'Connect'}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
