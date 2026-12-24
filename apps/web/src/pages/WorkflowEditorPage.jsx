import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Play, Plus, Save, ShieldCheck, FlaskConical } from 'lucide-react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  addEdge,
  useNodesState,
  useEdgesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { listNodeDefinitions, getNodeDefinition, validateWorkflowDefinition } from '@flowpilot/contracts';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const DEFAULT_WORKFLOW = {
  schemaVersion: '1.0',
  name: 'Untitled Workflow',
  description: '',
  trigger: { nodeId: 'trigger-1' },
  variables: {},
  nodes: [
    {
      id: 'trigger-1',
      type: 'trigger.manual',
      version: 1,
      label: 'Manual Trigger',
      position: { x: 120, y: 140 },
      config: {},
    },
  ],
  edges: [],
  settings: {
    executionTimeoutSeconds: 900,
    errorPolicy: 'stop',
    maxRetries: 2,
    approvalPolicy: 'workspace_default',
  },
};

function FlowPilotNode({ data, selected }) {
  const reg = getNodeDefinition(data.nodeType);
  const inputPorts = reg?.inputPorts ?? [{ name: 'input', label: 'Input' }];
  const outputPorts = reg?.outputPorts ?? [{ name: 'output', label: 'Output' }];
  const isTrigger = data.nodeType?.startsWith('trigger.');

  return (
    <div
      className={`min-w-[200px] rounded-xl border bg-surface px-3.5 py-3 text-card-foreground transition-all ${
        selected
          ? 'border-accent shadow-[0_0_0_2px_hsl(var(--accent)/0.25),0_12px_32px_-8px_rgba(0,0,0,0.6)]'
          : 'border-[var(--hairline-strong)] hover:border-foreground/25'
      }`}
    >
      {inputPorts.map((port, idx) => (
        <Handle
          key={port.name}
          type="target"
          position={Position.Left}
          id={port.name}
          style={{ top: `${((idx + 1) / (inputPorts.length + 1)) * 100}%` }}
          className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-accent"
        />
      ))}

      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium tracking-[-0.01em] text-foreground">
          {data.label || data.nodeType}
        </span>
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${isTrigger ? 'bg-accent' : 'bg-emerald-500'}`}
        />
      </div>
      <div className="mt-1.5 font-mono text-[10px] text-muted-foreground">{data.nodeType}</div>

      {outputPorts.map((port, idx) => (
        <Handle
          key={port.name}
          type="source"
          position={Position.Right}
          id={port.name}
          title={port.label}
          style={{ top: `${((idx + 1) / (outputPorts.length + 1)) * 100}%` }}
          className="!h-2.5 !w-2.5 !border-2 !border-surface !bg-accent"
        />
      ))}
    </div>
  );
}

const NODE_TYPES = { flowpilot: FlowPilotNode };

export function WorkflowEditorPage() {
  const { workflowId } = useParams();
  const isNew = !workflowId || workflowId === 'new';
  const navigate = useNavigate();
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const theme = useAppStore((s) => s.theme);

  const [wfMeta, setWfMeta] = useState(DEFAULT_WORKFLOW);
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [simResult, setSimResult] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const registry = useMemo(() => listNodeDefinitions(), []);

  const { data: loadedData } = useQuery({
    queryKey: ['workflow', workspaceId, workflowId],
    queryFn: () => apiRequest(`/workflows/${workflowId}`),
    enabled: !isNew && Boolean(workspaceId),
  });

  useEffect(() => {
    const def = isNew ? DEFAULT_WORKFLOW : loadedData?.workflow?.definition;
    if (!def) return;
    setWfMeta(def);
    setNodes(
      (def.nodes || []).map((n, idx) => ({
        id: n.id,
        type: 'flowpilot',
        position: n.position || { x: 100 + idx * 250, y: 140 },
        data: { label: n.label || n.type, nodeType: n.type, config: n.config || {}, version: n.version || 1 },
      }))
    );
    setEdges(
      (def.edges || []).map((e) => ({
        id: e.id,
        source: e.source,
        sourceHandle: e.sourcePort || 'output',
        target: e.target,
        targetHandle: e.targetPort || 'input',
        type: 'smoothstep',
        animated: true,
        style: { stroke: 'hsl(var(--accent))', strokeWidth: 1.75 },
        markerEnd: { type: MarkerType.ArrowClosed, color: 'hsl(var(--accent))' },
        label: e.sourcePort && e.sourcePort !== 'output' ? e.sourcePort : undefined,
      }))
    );
  }, [isNew, loadedData, setNodes, setEdges]);

  const onConnect = useCallback(
    (params) =>
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            id: `e-${Date.now()}`,
            type: 'smoothstep',
            animated: true,
            style: { stroke: 'hsl(var(--accent))', strokeWidth: 1.75 },
            markerEnd: { type: MarkerType.ArrowClosed, color: 'hsl(var(--accent))' },
          },
          eds
        )
      ),
    [setEdges]
  );

  function buildDefinitionFromCanvas() {
    const triggerNode = nodes.find((n) => n.data?.nodeType?.startsWith('trigger.')) || nodes[0];
    return {
      schemaVersion: '1.0',
      name: wfMeta.name || 'Untitled Workflow',
      description: wfMeta.description || '',
      trigger: { nodeId: triggerNode?.id || 'trigger-1' },
      variables: wfMeta.variables || {},
      nodes: nodes.map((n) => ({
        id: n.id,
        type: n.data.nodeType,
        version: n.data.version || 1,
        label: n.data.label,
        position: n.position,
        config: n.data.config || {},
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        sourcePort: e.sourceHandle || 'output',
        target: e.target,
        targetPort: e.targetHandle || 'input',
      })),
      settings: wfMeta.settings || DEFAULT_WORKFLOW.settings,
    };
  }

  function handleAddNode(type) {
    const reg = registry.find((r) => r.type === type);
    const id = `${type.split('.')[0]}-${Date.now().toString().slice(-4)}`;
    setNodes((nds) => [
      ...nds,
      {
        id,
        type: 'flowpilot',
        position: { x: 180 + nds.length * 60, y: 180 + (nds.length % 3) * 70 },
        data: { label: reg?.displayName || type, nodeType: type, config: {}, version: reg?.version || 1 },
      },
    ]);
    setSelectedNodeId(id);
  }

  async function handleSave() {
    setBusy(true);
    setStatusMsg('');
    try {
      const definition = buildDefinitionFromCanvas();
      if (isNew) {
        const res = await apiRequest('/workflows', { method: 'POST', body: { definition } });
        setValidationResult(res.validation);
        setStatusMsg('Workflow created');
        navigate(`/editor/${res.workflow.id}`, { replace: true });
      } else {
        const res = await apiRequest(`/workflows/${workflowId}`, {
          method: 'PATCH',
          body: { definition, changeSummary: 'Updated in visual editor' },
        });
        setValidationResult(res.validation);
        setStatusMsg(`Saved version ${res.workflow.current_version}`);
      }
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function handleValidate() {
    const def = buildDefinitionFromCanvas();
    const res = validateWorkflowDefinition(def);
    setValidationResult(res);
  }

  async function handleSimulate() {
    if (isNew) return setStatusMsg('Save workflow before simulating');
    setBusy(true);
    try {
      const res = await apiRequest(`/workflows/${workflowId}/simulate`, { method: 'POST', body: {} });
      setSimResult(res);
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleExecute(mode) {
    if (isNew) return setStatusMsg('Save workflow before running');
    setBusy(true);
    try {
      const res = await apiRequest(`/workflows/${workflowId}/${mode}`, { method: 'POST', body: {} });
      navigate(`/executions?runId=${res.run.id}`);
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  return (
    <div className="flex h-[calc(100vh-5.5rem)] flex-col gap-3">
      {/* Studio Toolbar */}
      <div className="verity-card flex flex-wrap items-center justify-between gap-2 rounded-xl p-2.5 sm:px-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            aria-label="Workflow name"
            value={wfMeta.name}
            onChange={(e) => setWfMeta((m) => ({ ...m, name: e.target.value }))}
            className="h-8 w-52 bg-background/80 text-sm font-medium"
          />
          {loadedData?.workflow && (
            <Badge variant="secondary" mono>
              v{loadedData.workflow.current_version} · {loadedData.workflow.status}
            </Badge>
          )}
          {statusMsg && (
            <span className="font-mono text-[11px] text-accent">{statusMsg}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" pill onClick={handleValidate} className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Validate
          </Button>
          <Button variant="outline" size="sm" pill onClick={handleSimulate} disabled={busy} className="gap-1.5">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
            Simulate
          </Button>
          <Button variant="outline" size="sm" pill onClick={() => handleExecute('test')} disabled={busy} className="gap-1.5">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Test Run
          </Button>
          <Button variant="secondary" size="sm" pill onClick={() => handleExecute('execute')} disabled={busy} className="gap-1.5">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3 w-3" />}
            Run Live
          </Button>
          <Button size="sm" pill onClick={handleSave} disabled={busy} className="gap-1.5">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Version
          </Button>
        </div>
      </div>

      {/* 3-Pane Editor Layout */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[232px_1fr_300px]">
        {/* Node Palette */}
        <div className="verity-card overflow-y-auto rounded-xl p-3">
          <div className="verity-eyebrow mb-2.5 px-1">Add Node</div>
          <div className="space-y-1">
            {registry.map((reg) => (
              <button
                key={reg.type}
                type="button"
                onClick={() => handleAddNode(reg.type)}
                className="group flex w-full items-center justify-between gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-[var(--hairline)] hover:bg-foreground/[0.04]"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-foreground">{reg.displayName}</div>
                  <div className="truncate font-mono text-[10px] text-muted-foreground">{reg.type}</div>
                </div>
                <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-accent" />
              </button>
            ))}
          </div>
        </div>

        {/* React Flow Canvas */}
        <div className="relative min-h-[360px] overflow-hidden rounded-xl border border-[var(--hairline)] bg-background/95 backdrop-blur-sm">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            colorMode={theme}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
            fitView
          >
            <Background gap={28} size={1} color={theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'} />
            <Controls />
            <MiniMap
              maskColor={theme === 'dark' ? 'rgba(9,9,11,0.75)' : 'rgba(250,250,250,0.75)'}
              nodeColor="hsl(var(--accent))"
            />
          </ReactFlow>
        </div>

        {/* Inspector Panel */}
        <div className="verity-card overflow-y-auto rounded-xl p-4 text-xs">
          <div className="verity-eyebrow mb-3">Inspector</div>
          {selectedNode ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium text-foreground">{selectedNode.id}</span>
                <Badge variant="default" mono>{selectedNode.data.nodeType}</Badge>
              </div>
              <div>
                <label htmlFor="node-label-input" className="mb-1.5 block font-medium text-foreground-secondary">
                  Label
                </label>
                <Input
                  id="node-label-input"
                  value={selectedNode.data.label || ''}
                  onChange={(e) =>
                    setNodes((nds) =>
                      nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: e.target.value } } : n))
                    )
                  }
                />
              </div>
              <div>
                <label htmlFor="node-config-json" className="mb-1.5 block font-medium text-foreground-secondary">
                  Config (JSON)
                </label>
                <textarea
                  id="node-config-json"
                  rows={10}
                  className="w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 p-2.5 font-mono text-[11px] leading-relaxed text-foreground focus-visible:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                  value={JSON.stringify(selectedNode.data.config || {}, null, 2)}
                  onChange={(e) => {
                    try {
                      const parsed = JSON.parse(e.target.value);
                      setNodes((nds) =>
                        nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, config: parsed } } : n))
                      );
                    } catch {
                      // allow typing incomplete json
                    }
                  }}
                />
              </div>
            </div>
          ) : (
            <p className="rounded-lg border border-[var(--hairline)] bg-background/50 p-3 leading-relaxed text-muted-foreground">
              Select a node on the canvas to inspect and configure its properties.
            </p>
          )}

          {validationResult && (
            <div className="mt-5 border-t pt-4">
              <div className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className={`h-3.5 w-3.5 ${validationResult.valid ? 'text-emerald-500' : 'text-red-400'}`} />
                <span>Validation: {validationResult.valid ? 'Passed' : 'Failed'}</span>
              </div>
              {validationResult.errors?.map((err, i) => (
                <div key={i} className="mt-1.5 text-red-400">• {err.message}</div>
              ))}
              {validationResult.warnings?.map((w, i) => (
                <div key={i} className="mt-1.5 text-amber-500">• {w.message}</div>
              ))}
            </div>
          )}

          {simResult && (
            <div className="mt-5 border-t pt-4">
              <div className="verity-eyebrow mb-2">Simulation Output</div>
              <pre className="max-h-56 overflow-auto rounded-lg border border-[var(--hairline)] bg-background/80 p-2.5 font-mono text-[10px] leading-relaxed text-foreground-secondary">
                {JSON.stringify(simResult.steps, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
