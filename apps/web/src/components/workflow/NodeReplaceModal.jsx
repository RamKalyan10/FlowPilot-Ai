import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Layers, RefreshCw, X, XCircle } from 'lucide-react';
import { NODE_DEFINITIONS, analyzeNodeReplacement, getNodeDefinition } from '@flowpilot/contracts';
import { apiRequest } from '@/services/apiClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';

export function NodeReplaceModal({
  open,
  onClose,
  workflowId,
  definition,
  selectedNode,
  integrations = [],
  onApply,
}) {
  const currentType = selectedNode?.data?.nodeType || '';
  const currentReg = getNodeDefinition(currentType);

  const nonTriggerNodes = useMemo(
    () => Object.values(NODE_DEFINITIONS).filter((n) => n.category !== 'trigger' && !n.type.startsWith('trigger.')),
    []
  );

  const providers = useMemo(() => {
    const map = new Map();
    for (const def of nonTriggerNodes) {
      const key = def.provider || def.category || 'core';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(def);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [nonTriggerNodes]);

  const [mode, setMode] = useState('operation'); // 'operation' | 'application'
  const [search, setSearch] = useState('');
  const [targetProvider, setTargetProvider] = useState(currentReg?.provider || currentReg?.category || '');
  const [targetType, setTargetType] = useState(currentType);
  const [selectedIntegrationId, setSelectedIntegrationId] = useState(selectedNode?.data?.config?.integrationId || '');
  const [requiredOverrides, setRequiredOverrides] = useState({});
  const [analysis, setAnalysis] = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!open || !selectedNode) return;
    const reg = getNodeDefinition(selectedNode.data?.nodeType);
    setTargetProvider(reg?.provider || reg?.category || '');
    setTargetType(selectedNode.data?.nodeType || '');
    setSelectedIntegrationId(selectedNode.data?.config?.integrationId || '');
    setRequiredOverrides({});
    setSearch('');
  }, [open, selectedNode]);

  const sameProviderOps = useMemo(
    () => nonTriggerNodes.filter((n) => (n.provider || n.category || 'core') === targetProvider),
    [nonTriggerNodes, targetProvider]
  );

  const filteredProviders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return providers;
    return providers.filter(
      ([prov, ops]) =>
        prov.toLowerCase().includes(q) ||
        ops.some((o) => o.displayName.toLowerCase().includes(q) || o.type.toLowerCase().includes(q))
    );
  }, [providers, search]);

  useEffect(() => {
    if (!open || !selectedNode || !targetType) return;
    let cancelled = false;
    async function runCheck() {
      setChecking(true);
      try {
        if (workflowId && workflowId !== 'new') {
          const res = await apiRequest(`/workflows/${workflowId}/nodes/compatibility`, {
            method: 'POST',
            body: { definition, nodeId: selectedNode.id, mode: 'replace', newType: targetType },
          });
          if (!cancelled) setAnalysis(res);
        } else {
          const res = analyzeNodeReplacement({ definition, nodeId: selectedNode.id, newType: targetType });
          if (!cancelled) setAnalysis(res);
        }
      } catch {
        const fallback = analyzeNodeReplacement({ definition, nodeId: selectedNode.id, newType: targetType });
        if (!cancelled) setAnalysis(fallback);
      } finally {
        if (!cancelled) setChecking(false);
      }
    }
    runCheck();
    return () => {
      cancelled = true;
    };
  }, [open, workflowId, definition, selectedNode, targetType]);

  if (!open || !selectedNode) return null;

  const targetReg = getNodeDefinition(targetType);
  const matchingIntegrations = integrations.filter(
    (i) => i.status === 'connected' && (!targetReg?.provider || i.provider === targetReg.provider)
  );

  function handleApply() {
    if (!targetReg) return;
    const baseConfig = { ...(analysis?.compatibleConfig || {}), ...requiredOverrides };
    if (selectedIntegrationId) {
      baseConfig.integrationId = selectedIntegrationId;
    } else if (matchingIntegrations.length === 1 && targetReg.provider) {
      baseConfig.integrationId = matchingIntegrations[0].id;
    }
    onApply({
      nodeId: selectedNode.id,
      newType: targetType,
      newLabel:
        !selectedNode.data?.label || selectedNode.data.label === currentReg?.displayName
          ? targetReg.displayName
          : selectedNode.data.label,
      newConfig: baseConfig,
      portIssues: analysis?.portIssues || [],
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--hairline)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <RefreshCw className="h-4 w-4 text-accent" />
            <div>
              <h2 className="text-sm font-semibold">Change Application or Operation</h2>
              <p className="text-[11px] text-muted-foreground">
                Replacing <span className="font-mono text-foreground">{selectedNode.data?.label || selectedNode.id}</span> ({currentType})
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-4 overflow-y-auto p-5 md:grid-cols-2">
          {/* Left: Choose Application / Operation */}
          <div className="space-y-3">
            <div className="flex rounded-lg border border-[var(--hairline)] bg-surface p-1 text-xs">
              <button
                type="button"
                onClick={() => setMode('operation')}
                className={`flex-1 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  mode === 'operation' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Same App Operation
              </button>
              <button
                type="button"
                onClick={() => setMode('application')}
                className={`flex-1 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  mode === 'application' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Switch Application
              </button>
            </div>

            {mode === 'application' && (
              <div className="space-y-2">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search app or operation (e.g. postgresql, slack)..."
                  className="h-8 text-xs"
                />
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-[var(--hairline)] bg-surface/50 p-1.5">
                  {filteredProviders.map(([prov, ops]) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => {
                        setTargetProvider(prov);
                        if (ops[0]) setTargetType(ops[0].type);
                      }}
                      className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                        targetProvider === prov ? 'bg-accent/15 text-accent font-medium' : 'hover:bg-background/70'
                      }`}
                    >
                      <span className="capitalize">{prov.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">{ops.length} ops</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-muted-foreground">Operation</label>
              <Select value={targetType} onChange={(e) => setTargetType(e.target.value)} className="h-9 text-xs">
                {sameProviderOps.map((op) => (
                  <option key={op.type} value={op.type}>
                    {op.displayName} ({op.type})
                  </option>
                ))}
              </Select>
              {targetReg?.description && <p className="text-[11px] text-muted-foreground">{targetReg.description}</p>}
            </div>

            {targetReg?.provider && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-muted-foreground">Connection / Credential</label>
                <Select
                  value={selectedIntegrationId}
                  onChange={(e) => setSelectedIntegrationId(e.target.value)}
                  className="h-9 text-xs"
                >
                  <option value="">Workspace default connected {targetReg.provider}</option>
                  {matchingIntegrations.map((integ) => (
                    <option key={integ.id} value={integ.id}>
                      {integ.account_label || integ.provider} ({integ.access_mode || 'read_write'})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {analysis?.missingRequired?.length > 0 && (
              <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <p className="text-[11px] font-semibold text-amber-300">Required Fields for New Node</p>
                {analysis.missingRequired.map((reqKey) => (
                  <div key={reqKey} className="space-y-1">
                    <label className="text-[10px] font-mono text-muted-foreground">{reqKey}</label>
                    <Input
                      value={requiredOverrides[reqKey] ?? ''}
                      onChange={(e) => setRequiredOverrides((prev) => ({ ...prev, [reqKey]: e.target.value }))}
                      placeholder={`Enter ${reqKey} or {{nodes...}}`}
                      className="h-8 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Compatibility Report */}
          <div className="space-y-3 rounded-xl border border-[var(--hairline)] bg-surface/60 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <Layers className="h-3.5 w-3.5 text-accent" />
                Compatibility Preview
              </span>
              {checking && <span className="font-mono text-[10px] text-muted-foreground">Checking...</span>}
            </div>

            {analysis && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2 rounded-lg border border-[var(--hairline)] bg-background/60 px-3 py-2 font-mono text-[11px]">
                  <span className="truncate">{currentType}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="truncate font-semibold text-accent">{targetType}</span>
                </div>

                <div>
                  <p className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">Preserved Fields</p>
                  {analysis.preservedKeys?.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {analysis.preservedKeys.map((k) => (
                        <Badge key={k} variant="success" className="font-mono text-[10px]">
                          <CheckCircle2 className="mr-1 h-2.5 w-2.5" />
                          {k}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">No shared config keys preserved.</p>
                  )}
                </div>

                {analysis.droppedKeys?.length > 0 && (
                  <div>
                    <p className="mb-1 text-[10px] uppercase tracking-wider text-amber-400">Dropped Incompatible Keys</p>
                    <div className="flex flex-wrap gap-1">
                      {analysis.droppedKeys.map((k) => (
                        <Badge key={k} variant="warning" className="font-mono text-[10px]">
                          <XCircle className="mr-1 h-2.5 w-2.5" />
                          {k}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {analysis.portIssues?.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Outgoing connections will re-map cleanly:
                    </div>
                    <ul className="mt-1 list-disc pl-4 font-mono text-[10px]">
                      {analysis.portIssues.map((p) => (
                        <li key={p.edgeId}>
                          {p.oldPort} -&gt; {p.suggestedPort}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {analysis.affectedDownstream?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Affected Downstream References ({analysis.affectedDownstream.length})
                    </p>
                    {analysis.affectedDownstream.map((ref, idx) => (
                      <div
                        key={`${ref.nodeId}-${idx}`}
                        className={`rounded-lg border p-2 text-[11px] ${
                          ref.compatible
                            ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-200'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                        }`}
                      >
                        <div className="font-medium">
                          {ref.label} <span className="font-mono text-[10px] opacity-80">({ref.fieldPath || 'output'})</span>
                        </div>
                        {ref.suggestion && <p className="mt-0.5 text-[10px] opacity-90">{ref.suggestion}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] px-5 py-3.5">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={handleApply} disabled={!targetType || targetType === currentType}>
            Apply Node Change
          </Button>
        </div>
      </div>
    </div>
  );
}
