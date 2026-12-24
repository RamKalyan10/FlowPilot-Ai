import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plug, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';

export function IntegrationsPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const [searchParams, setSearchParams] = useSearchParams();
  const [feedback, setFeedback] = useState(null);
  const [busyProvider, setBusyProvider] = useState(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const connectedProvider = searchParams.get('connected');
    const oauthError = searchParams.get('error');
    if (connectedProvider) {
      setFeedback({ type: 'success', text: `Connected ${connectedProvider}.` });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
      setSearchParams({}, { replace: true });
    } else if (oauthError) {
      setFeedback({ type: 'error', text: `OAuth connection failed: ${oauthError}` });
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, queryClient, workspaceId]);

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
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <span className="verity-section-pill">Connected Stack</span>
          <h1 className="mt-3 text-3xl font-medium tracking-[-0.03em] sm:text-4xl">Integrations</h1>
          <p className="mt-1.5 max-w-2xl text-[15px] text-muted-foreground">
            Connect external services via OAuth 2.0 and configure read/write restrictions. Credentials are encrypted with AES-256-GCM on the backend.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-surface px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" />
          AES-256-GCM Vault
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

      {providers.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <Plug className="h-5 w-5 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">No integration providers returned by the API.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {providers.map((p) => {
            const activeConn = connected.find((c) => c.provider === p.provider);
            const isBusy = busyProvider === p.provider;
            return (
              <Card key={p.provider} hover className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-foreground/[0.04] font-mono text-xs font-medium uppercase text-accent">
                        {(p.name || p.provider).slice(0, 2)}
                      </span>
                      <CardTitle>{p.name}</CardTitle>
                    </div>
                    {activeConn ? (
                      <Badge dot mono variant={activeConn.connection_status === 'connected' ? 'success' : 'destructive'}>
                        {activeConn.connection_status}
                      </Badge>
                    ) : !p.configured ? (
                      <Badge mono variant="secondary">not_configured</Badge>
                    ) : (
                      <Badge mono variant="outline">disconnected</Badge>
                    )}
                  </div>
                  <CardDescription className="pt-1.5">{p.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded-lg border border-[var(--hairline)] bg-background/50 px-3 py-2">
                    <span className="verity-eyebrow mr-2 text-[10px]">Actions</span>
                    <span className="text-foreground-secondary">
                      {p.actions.length ? p.actions.join(', ') : 'Triggers only'}
                    </span>
                  </div>

                  {activeConn && (
                    <div className="space-y-1.5">
                      <label htmlFor={`access-${p.provider}`} className="block text-[11px] font-medium text-foreground-secondary">
                        Access Restriction
                      </label>
                      <Select
                        id={`access-${p.provider}`}
                        value={activeConn.access_mode || 'read_write'}
                        disabled={isBusy}
                        onChange={(e) =>
                          restrictionMutation.mutate({
                            id: activeConn.id,
                            provider: p.provider,
                            accessMode: e.target.value,
                          })
                        }
                        className="h-8 text-xs"
                      >
                        <option value="read_write">Read & Write (Full Access)</option>
                        <option value="read_only">Read Only (Block Writes)</option>
                        <option value="disabled">Disabled (Pause All)</option>
                      </Select>
                    </div>
                  )}

                  {!p.configured && (
                    <p className="rounded-lg border border-[var(--hairline)] bg-background/60 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
                      {p.setupInstructions}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {activeConn ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          pill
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
                          pill
                          disabled={isBusy}
                          onClick={() => disconnectMutation.mutate({ id: activeConn.id, provider: p.provider })}
                        >
                          Disconnect
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        pill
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
      )}
    </div>
  );
}
