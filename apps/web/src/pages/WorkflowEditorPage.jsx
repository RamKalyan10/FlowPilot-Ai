import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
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

  return (
    <div
      className={`min-w-[180px] rounded-lg border bg-card px-3 py-2 text-card-foreground shadow-sm transition-shadow ${
        selected ? 'border-primary ring-2 ring-primary/30' : 'border-border'
      }`}
    >
      {inputPorts.map((port, idx) => (
        <Handle
          key={port.name}
          type="target"
          position={Position.Left}
          id={port.name}
          style={{ top: `${((idx + 1) / (inputPorts.length + 1)) * 100}%` }}
          className="!h-2.5 !w-2.5 !border-2 !border-background !bg-primary"
        />
      ))}

      <div className="text-xs font-semibold leading-tight">{data.label || data.nodeType}</div>
      <div className="mt-1 text-[10px] text-muted-foreground">{data.nodeType}</div>

      {outputPorts.map((port, idx) => (
        <Handle
          key={port.name}
          type="source"
          position={Position.Right}
          id={port.name}
          title={port.label}
          style={{ top: `${((idx + 1) / (outputPorts.length + 1)) * 100}%` }}
          className="!h-2.5 !w-2.5 !border-2 !border-background !bg-primary"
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
        style: { stroke: 'hsl(var(--primary))', strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: 'hsl(var(--primary))' },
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
            style: { stroke: 'hsl(var(--primary))', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: 'hsl(var(--primary))' },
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
    <div className="flex h-[calc(100vh-5rem)] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
        <div className="flex items-center gap-3">
          <Input
            value={wfMeta.name}
            onChange={(e) => setWfMeta((m) => ({ ...m, name: e.target.value }))}
            className="h-8 w-56 font-medium"
          />
          {loadedData?.workflow && (
            <Badge variant="secondary">v{loadedData.workflow.current_version} · {loadedData.workflow.status}</Badge>
          )}
          {statusMsg && <span className="text-xs text-muted-foreground">{statusMsg}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleValidate}>Validate</Button>
          <Button variant="outline" size="sm" onClick={handleSimulate} disabled={busy} className="gap-1.5">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Simulate
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExecute('test')} disabled={busy} className="gap-1.5">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Test Run
          </Button>
          <Button variant="secondary" size="sm" onClick={() => handleExecute('execute')} disabled={busy} className="gap-1.5">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Run Live
          </Button>
          <Button size="sm" onClick={handleSave} disabled={busy} className="gap-1.5">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Version
          </Button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[220px_1fr_280px]">
        {/* Node Palette */}
        <div className="overflow-y-auto rounded-lg border bg-card p-3">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Add Node</div>
          <div className="space-y-1">
            {registry.map((reg) => (
              <button
                key={reg.type}
                type="button"
                onClick={() => handleAddNode(reg.type)}
                className="w-full rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
              >
                <div className="font-medium">{reg.displayName}</div>
                <div className="text-[10px] text-muted-foreground">{reg.type}</div>
              </button>
            ))}
          </div>
        </div>

        {/* React Flow Canvas */}
        <div className="relative overflow-hidden rounded-lg border bg-background">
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
            <Background />
            <Controls />
            <MiniMap />
          </ReactFlow>
        </div>

        {/* Inspector Panel */}
        <div className="overflow-y-auto rounded-lg border bg-card p-3 text-xs">
          {selectedNode ? (
            <div className="space-y-3">
              <div className="font-semibold">Node: {selectedNode.id}</div>
              <Badge variant="secondary">{selectedNode.data.nodeType}</Badge>
              <div>
                <label className="mb-1 block font-medium">Label</label>
                <Input
                  value={selectedNode.data.label || ''}
                  onChange={(e) =>
                    setNodes((nds) =>
                      nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: e.target.value } } : n))
                    )
                  }
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Config (JSON)</label>
                <textarea
                  rows={8}
                  className="w-full rounded-md border bg-background p-2 font-mono text-[11px]"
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
            <p className="text-muted-foreground">Select a node on the canvas to inspect and configure it.</p>
          )}

          {validationResult && (
            <div className="mt-4 border-t pt-3">
              <div className="font-semibold">Validation: {validationResult.valid ? 'Passed' : 'Failed'}</div>
              {validationResult.errors?.map((err, i) => (
                <div key={i} className="mt-1 text-destructive">• {err.message}</div>
              ))}
              {validationResult.warnings?.map((w, i) => (
                <div key={i} className="mt-1 text-amber-600">• {w.message}</div>
              ))}
            </div>
          )}

          {simResult && (
            <div className="mt-4 border-t pt-3">
              <div className="font-semibold">Simulation Output (Isolated Fixtures)</div>
              <pre className="mt-1 max-h-48 overflow-auto rounded bg-muted p-2 text-[10px]">
                {JSON.stringify(simResult.steps, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
