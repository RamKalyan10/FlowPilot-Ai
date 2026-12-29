import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Braces, ChevronDown, ChevronRight, RefreshCw, ShieldAlert } from 'lucide-react';
import { getNodeDefinition } from '@flowpilot/contracts';
import { apiRequest } from '@/services/apiClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';

const MULTILINE_KEYS = new Set(['body', 'content', 'prompt', 'systemPrompt', 'systemInstruction', 'instruction', 'text', 'sql', 'description', 'query']);

function JsonFieldInput({ id, value, onChange }) {
  const [text, setText] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [parseErr, setParseErr] = useState(null);

  return (
    <div className="space-y-1">
      <textarea
        id={id}
        rows={4}
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (!next.trim()) {
            setParseErr(null);
            onChange(undefined);
            return;
          }
          try {
            const parsed = JSON.parse(next);
            setParseErr(null);
            onChange(parsed);
          } catch (err) {
            setParseErr(err.message);
          }
        }}
        className="w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 p-2 font-mono text-[11px] leading-relaxed text-foreground focus-visible:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
      />
      {parseErr && <p className="text-[10px] text-red-400">Invalid JSON: {parseErr}</p>}
    </div>
  );
}

export function NodeSchemaInspector({
  selectedNode,
  integrations = [],
  upstreamNodes = [],
  onChangeLabel,
  onChangeConfig,
  embedded = false,
}) {
  const [showRawJson, setShowRawJson] = useState(false);
  const [rawText, setRawText] = useState('');
  const [rawError, setRawError] = useState(null);
  const [fetchedModels, setFetchedModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [exprPickerKey, setExprPickerKey] = useState(null);

  if (!selectedNode) {
    return (
      <p className="rounded-lg border border-[var(--hairline)] bg-background/50 p-3 leading-relaxed text-muted-foreground">
        Select a node on the canvas to inspect and configure its properties.
      </p>
    );
  }

  const nodeType = selectedNode.data?.nodeType;
  const reg = getNodeDefinition(nodeType);
  const config = selectedNode.data?.config || {};
  const properties = reg?.configSchema?.properties || {};
  const requiredSet = new Set(reg?.configSchema?.required || []);

  const providerId = reg?.provider;
  const matchingConnections = providerId
    ? integrations.filter((i) => i.provider === providerId)
    : [];
  const connectedForProvider = matchingConnections.filter((i) => i.connection_status === 'connected');

  const updateField = (key, val) => {
    const next = { ...config };
    if (val === undefined || val === '') {
      delete next[key];
    } else {
      next[key] = val;
    }
    onChangeConfig(next);
  };

  async function handleFetchModels() {
    const aiProv = config.aiProvider && config.aiProvider !== 'default' ? config.aiProvider : providerId;
    const conn = integrations.find((i) => i.provider === aiProv && i.connection_status === 'connected');
    if (!conn) return;
    setLoadingModels(true);
    try {
      const res = await apiRequest(`/integrations/${conn.id}/models`);
      setFetchedModels(res.models || []);
    } catch {
      setFetchedModels([]);
    } finally {
      setLoadingModels(false);
    }
  }

  const riskVariant =
    reg?.riskCategory === 'read_only'
      ? 'success'
      : reg?.riskCategory === 'privileged_db'
      ? 'destructive'
      : 'warning';

  return (
    <div className="space-y-4">
      {!embedded && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-xs font-medium text-foreground">{selectedNode.id}</span>
            <Badge variant="default" mono>{nodeType}</Badge>
          </div>

          {reg?.description && (
            <p className="text-[11px] leading-relaxed text-muted-foreground">{reg.description}</p>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {reg?.riskCategory && <Badge mono variant={riskVariant}>{reg.riskCategory}</Badge>}
        <Badge mono variant="outline">{reg?.supportsRetry === false ? 'no auto-retry' : 'retryable'}</Badge>
      </div>

      {/* Label */}
      <div>
        <label htmlFor="node-label-input" className="mb-1 block font-medium text-foreground-secondary">
          Node Label
        </label>
        <Input
          id="node-label-input"
          value={selectedNode.data?.label || ''}
          onChange={(e) => onChangeLabel(e.target.value)}
        />
      </div>

      {/* Provider Connection Warning */}
      {providerId && connectedForProvider.length === 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div>
            <span>No connected <strong>{providerId}</strong> integration found. </span>
            <Link to="/integrations" className="underline hover:text-amber-200">
              Connect it in Integrations
            </Link>
          </div>
        </div>
      )}

      {/* Dynamic Schema Form Fields */}
      <div className="space-y-3 border-t border-[var(--hairline)] pt-3">
        {Object.entries(properties).map(([key, schema]) => {
          const isReq = requiredSet.has(key);
          const fieldId = `cfg-${selectedNode.id}-${key}`;
          const label = schema.title || key;

          if (key === 'integrationId' && providerId) {
            return (
              <div key={key}>
                <label htmlFor={fieldId} className="mb-1 block font-medium text-foreground-secondary">
                  {label}
                </label>
                <Select
                  id={fieldId}
                  value={config.integrationId || ''}
                  onChange={(e) => updateField('integrationId', e.target.value)}
                  className="h-8 text-xs"
                >
                  <option value="">Default active {providerId} connection</option>
                  {matchingConnections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.account_label || c.provider_account_id} ({c.connection_status})
                    </option>
                  ))}
                </Select>
              </div>
            );
          }

          if (Array.isArray(schema.enum)) {
            return (
              <div key={key}>
                <label htmlFor={fieldId} className="mb-1 block font-medium text-foreground-secondary">
                  {label} {isReq && <span className="text-red-400">*</span>}
                </label>
                <Select
                  id={fieldId}
                  value={config[key] ?? schema.default ?? ''}
                  onChange={(e) => updateField(key, e.target.value)}
                  className="h-8 text-xs"
                >
                  {!isReq && <option value="">Select...</option>}
                  {schema.enum.map((opt) => (
                    <option key={String(opt)} value={opt}>{String(opt)}</option>
                  ))}
                </Select>
              </div>
            );
          }

          if (schema.type === 'boolean') {
            return (
              <label key={key} htmlFor={fieldId} className="flex cursor-pointer items-center gap-2 pt-1">
                <input
                  id={fieldId}
                  type="checkbox"
                  checked={Boolean(config[key] ?? schema.default ?? false)}
                  onChange={(e) => updateField(key, e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[var(--hairline-strong)] accent-accent"
                />
                <span className="font-medium text-foreground-secondary">{label}</span>
              </label>
            );
          }

          if (schema.type === 'integer' || schema.type === 'number') {
            return (
              <div key={key}>
                <label htmlFor={fieldId} className="mb-1 block font-medium text-foreground-secondary">
                  {label} {isReq && <span className="text-red-400">*</span>}
                </label>
                <Input
                  id={fieldId}
                  type="number"
                  step={schema.type === 'number' ? '0.1' : '1'}
                  min={schema.minimum}
                  max={schema.maximum}
                  value={config[key] ?? ''}
                  placeholder={schema.default !== undefined ? String(schema.default) : ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') return updateField(key, undefined);
                    const parsed = schema.type === 'integer' ? parseInt(raw, 10) : parseFloat(raw);
                    if (!Number.isNaN(parsed)) updateField(key, parsed);
                  }}
                />
              </div>
            );
          }

          if (schema.type === 'object' || schema.type === 'array') {
            return (
              <div key={key}>
                <label htmlFor={fieldId} className="mb-1 block font-medium text-foreground-secondary">
                  {label} {isReq && <span className="text-red-400">*</span>}
                </label>
                <JsonFieldInput
                  id={fieldId}
                  key={`${selectedNode.id}-${key}`}
                  value={config[key] ?? schema.default ?? (schema.type === 'array' ? [] : {})}
                  onChange={(v) => updateField(key, v)}
                />
              </div>
            );
          }

          const showModelPicker =
            key === 'model' &&
            (providerId === 'google_gemini' ||
              providerId === 'groq' ||
              config.aiProvider === 'google_gemini' ||
              config.aiProvider === 'groq');

          const isMultiline = MULTILINE_KEYS.has(key);
          const exprTokens = upstreamNodes.flatMap((u) => {
            const uReg = getNodeDefinition(u.data?.nodeType || u.type);
            const uFields = Object.keys(uReg?.outputSchema?.properties || {});
            const uName = u.data?.label || u.label || u.id;
            const list = [{ label: `${uName} output`, token: `{{nodes.${u.id}.output}}` }];
            for (const f of uFields.slice(0, 6)) {
              list.push({ label: `${uName}.${f}`, token: `{{nodes.${u.id}.output.${f}}}` });
            }
            return list;
          });

          return (
            <div key={key}>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor={fieldId} className="font-medium text-foreground-secondary">
                  {label} {isReq && <span className="text-red-400">*</span>}
                </label>
                <div className="flex items-center gap-2">
                  {exprTokens.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExprPickerKey((cur) => (cur === key ? null : key))}
                      title="Insert data expression from upstream nodes"
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-accent hover:bg-accent/10"
                    >
                      <Braces className="h-2.5 w-2.5" />
                      Expr
                    </button>
                  )}
                  {showModelPicker && (
                    <button
                      type="button"
                      onClick={handleFetchModels}
                      className="inline-flex items-center gap-1 text-[10px] text-accent hover:underline"
                    >
                      <RefreshCw className={`h-2.5 w-2.5 ${loadingModels ? 'animate-spin' : ''}`} />
                      Fetch Live Models
                    </button>
                  )}
                </div>
              </div>
              {exprPickerKey === key && (
                <div className="mb-1.5 flex flex-wrap gap-1 rounded-lg border border-accent/25 bg-accent/5 p-1.5">
                  {exprTokens.map((item) => (
                    <button
                      key={item.token}
                      type="button"
                      onClick={() => {
                        const existing = config[key] ? String(config[key]) : '';
                        const sep = existing && !existing.endsWith(' ') && !existing.endsWith('\n') ? ' ' : '';
                        updateField(key, `${existing}${sep}${item.token}`);
                        setExprPickerKey(null);
                      }}
                      className="rounded border border-[var(--hairline-strong)] bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:border-accent/50 hover:text-accent"
                    >
                      + {item.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const existing = config[key] ? String(config[key]) : '';
                      updateField(key, `${existing}{{loop.item}}`);
                      setExprPickerKey(null);
                    }}
                    className="rounded border border-[var(--hairline-strong)] bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 hover:border-accent/50"
                  >
                    + loop.item
                  </button>
                </div>
              )}

              {showModelPicker && fetchedModels.length > 0 ? (
                <Select
                  id={fieldId}
                  value={config[key] ?? schema.default ?? ''}
                  onChange={(e) => updateField(key, e.target.value)}
                  className="h-8 text-xs"
                >
                  {fetchedModels.map((m) => (
                    <option key={m.id} value={m.id}>{m.displayName || m.id}</option>
                  ))}
                </Select>
              ) : isMultiline ? (
                <textarea
                  id={fieldId}
                  rows={3}
                  value={config[key] ?? ''}
                  placeholder={schema.default !== undefined ? String(schema.default) : ''}
                  onChange={(e) => updateField(key, e.target.value)}
                  className="w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 p-2 font-mono text-[11px] leading-relaxed text-foreground focus-visible:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                />
              ) : (
                <Input
                  id={fieldId}
                  value={Array.isArray(config[key]) ? config[key].join(', ') : (config[key] ?? '')}
                  placeholder={schema.default !== undefined ? String(schema.default) : ''}
                  onChange={(e) => updateField(key, e.target.value)}
                />
              )}
              {schema.description && (
                <p className="mt-1 text-[10px] text-muted-foreground">{schema.description}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Output Schema Documentation */}
      {reg?.outputSchema?.properties && (
        <div className="rounded-lg border border-[var(--hairline)] bg-background/50 p-2.5">
          <div className="verity-eyebrow mb-1 text-[10px]">Expected Outputs</div>
          <div className="flex flex-wrap gap-1">
            {Object.keys(reg.outputSchema.properties).map((k) => (
              <Badge key={k} mono variant="outline">{k}</Badge>
            ))}
          </div>
        </div>
      )}

      {reg?.riskCategory === 'privileged_db' && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-[10px] text-red-300">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Privileged database mutation: requires Read & Write access mode set by a Workspace Admin.</span>
        </div>
      )}

      {/* Collapsible Raw JSON Override */}
      <div className="border-t border-[var(--hairline)] pt-2">
        <button
          type="button"
          onClick={() => {
            setRawText(JSON.stringify(config, null, 2));
            setRawError(null);
            setShowRawJson((v) => !v);
          }}
          className="flex w-full items-center justify-between py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          <span>Raw Config JSON</span>
          {showRawJson ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        {showRawJson && (
          <div className="mt-2 space-y-1">
            <textarea
              id="node-config-json"
              rows={8}
              className="w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 p-2 font-mono text-[11px] leading-relaxed text-foreground"
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                try {
                  const parsed = JSON.parse(e.target.value);
                  setRawError(null);
                  onChangeConfig(parsed);
                } catch (err) {
                  setRawError(err.message);
                }
              }}
            />
            {rawError && <p className="text-[10px] text-red-400">{rawError}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
