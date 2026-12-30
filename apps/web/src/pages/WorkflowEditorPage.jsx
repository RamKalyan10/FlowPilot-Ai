import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Box,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cog,
  Copy,
  Database,
  FlaskConical,
  GitBranch,
  Globe,
  History,
  Info,
  Layers,
  LayoutGrid,
  Loader2,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Power,
  Redo2,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Terminal,
  Trash2,
  Undo2,
  Wand2,
  Webhook,
  Zap,
} from 'lucide-react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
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
import {
  listNodeDefinitions,
  getNodeDefinition,
  validateWorkflowDefinition,
  analyzeNodeDisable,
} from '@flowpilot/contracts';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { useCopilotContext } from '@/hooks/useCopilotContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { NodeSchemaInspector } from '@/components/workflow/NodeSchemaInspector';
import { NodeReplaceModal } from '@/components/workflow/NodeReplaceModal';
import { WorkflowSettingsModal } from '@/components/workflow/WorkflowSettingsModal';
import { VersionHistoryDrawer } from '@/components/workflow/VersionHistoryDrawer';
import { StickyNoteNode } from '@/components/workflow/StickyNoteNode';
import {
  autoLayoutNodes,
  computeUpstreamNodes,
  isValidWorkflowConnection,
} from '@/components/workflow/canvasUtils';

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
      position: { x: 180, y: 180 },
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

const PALETTE_GROUPS = [
  { key: 'triggers', label: 'Triggers', icon: Zap, categories: ['trigger'] },
  { key: 'actions', label: 'Actions', icon: Play, categories: ['http', 'browser'] },
  { key: 'ai', label: 'AI', icon: Sparkles, categories: ['ai'] },
  { key: 'data', label: 'Data', icon: Layers, categories: ['data'] },
  { key: 'flow', label: 'Flow Control', icon: GitBranch, categories: ['logic', 'control'] },
  { key: 'integrations', label: 'Integrations', icon: LayoutGrid, categories: ['integration'] },
];

const QUICK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'triggers', label: 'Triggers' },
  { key: 'actions', label: 'Actions' },
  { key: 'ai', label: 'AI' },
  { key: 'flow', label: 'Flow' },
];

function getNodeVisualMeta(nodeType = '') {
  if (nodeType === 'trigger.schedule') return { icon: Calendar, tone: 'cyan' };
  if (nodeType === 'trigger.webhook') return { icon: Webhook, tone: 'cyan' };
  if (nodeType === 'trigger.database_event') return { icon: Database, tone: 'cyan' };
  if (nodeType.startsWith('trigger.')) return { icon: Play, tone: 'cyan' };
  if (nodeType.startsWith('ai.')) return { icon: Sparkles, tone: 'accent' };
  if (nodeType.startsWith('logic.') || nodeType.startsWith('control.')) return { icon: GitBranch, tone: 'amber' };
  if (nodeType.startsWith('data.')) return { icon: Database, tone: 'emerald' };
  if (nodeType.startsWith('http.') || nodeType.startsWith('browser.')) return { icon: Globe, tone: 'blue' };
  return { icon: Box, tone: 'emerald' };
}

function getToneClasses(tone) {
  switch (tone) {
    case 'cyan':
    case 'accent':
      return 'border-accent/40 bg-accent/15 text-accent';
    case 'amber':
      return 'border-amber-500/35 bg-amber-500/15 text-amber-300';
    case 'blue':
      return 'border-sky-500/35 bg-sky-500/15 text-sky-300';
    default:
      return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-400';
  }
}

function getNodeTip(nodeType, reg) {
  if (nodeType === 'trigger.manual') {
    return 'Use a Manual Trigger to test and build your workflow step-by-step.';
  }
  if (nodeType === 'trigger.schedule') {
    return 'Configure cron and an IANA timezone such as Asia/Kolkata or UTC.';
  }
  if (nodeType === 'trigger.webhook') {
    return 'Add a signing secret to verify incoming webhook requests automatically.';
  }
  if (reg?.provider) {
    return `Connect ${reg.provider} in Integrations and verify allowed permissions under Manage.`;
  }
  if (nodeType?.startsWith('ai.')) {
    return 'Reference upstream outputs in prompts using {{nodes.<nodeId>.output}}.';
  }
  return 'Connect the output handle on the right to the next step on the canvas.';
}

function FlowPilotNode({ id, data, selected }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const reg = getNodeDefinition(data.nodeType);
  const inputPorts = reg?.inputPorts ?? [{ name: 'input', label: 'Input' }];
  const outputPorts = reg?.outputPorts ?? [{ name: 'output', label: 'Output' }];
  const { icon: NodeIcon, tone } = getNodeVisualMeta(data.nodeType);
  const isDisabled = Boolean(data.disabled);

  return (
    <div
      className={`group relative min-w-[235px] rounded-2xl border bg-[hsl(var(--card)/0.92)] px-4 py-3.5 text-card-foreground backdrop-blur-md transition-all ${
        isDisabled
          ? 'border-dashed border-amber-500/45 opacity-55'
          : selected
            ? 'border-accent shadow-[0_0_26px_-4px_hsl(var(--accent)/0.45),0_0_0_1px_hsl(var(--accent)/0.35)]'
            : 'border-[var(--hairline-strong)] hover:border-accent/45'
      }`}
    >
      {inputPorts.map((port, idx) => (
        <Handle
          key={port.name}
          type="target"
          position={Position.Left}
          id={port.name}
          style={{ top: `${((idx + 1) / (inputPorts.length + 1)) * 100}%` }}
          className="!h-3 !w-3 !rounded-full !border-2 !border-accent !bg-background transition-transform hover:scale-125"
        />
      ))}

      <div className="flex items-center gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${getToneClasses(tone)}`}
        >
          <NodeIcon className="h-4 w-4" />
        </span>

        <div className="min-w-0 flex-1 pr-4">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-foreground">
              {data.label || reg?.displayName || data.nodeType}
            </span>
            {isDisabled && (
              <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
                OFF
              </span>
            )}
            {data.testStatus === 'passed' && (
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" title="Last step test passed" />
            )}
            {data.testStatus === 'failed' && (
              <span className="h-2 w-2 shrink-0 rounded-full bg-red-400" title="Last step test failed" />
            )}
          </div>
          <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
            {data.nodeType}
          </div>
        </div>

        <button
          type="button"
          aria-label={`Node actions for ${data.label || data.nodeType}`}
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((v) => !v);
          }}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
        >
          <MoreVertical className="h-3.5 w-3.5" />
        </button>
      </div>

      {menuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="verity-glass absolute right-2 top-11 z-30 w-44 rounded-xl border border-[var(--hairline-strong)] p-1 text-[11px] shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              data.onOpenReplace?.(id);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-white/[0.06]"
          >
            <RefreshCw className="h-3 w-3 text-accent" />
            Change App / Op
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              data.onToggleDisable?.(id);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-white/[0.06]"
          >
            <Power className="h-3 w-3 text-amber-300" />
            {isDisabled ? 'Enable Node' : 'Disable Node'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              data.onDuplicate?.(id);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-white/[0.06]"
          >
            <Copy className="h-3 w-3 text-accent" />
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              data.onDelete?.(id);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-400 hover:bg-red-500/10"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      )}

      {outputPorts.map((port, idx) => (
        <Handle
          key={port.name}
          type="source"
          position={Position.Right}
          id={port.name}
          title={port.label}
          style={{ top: `${((idx + 1) / (outputPorts.length + 1)) * 100}%` }}
          className="!h-3 !w-3 !rounded-full !border-2 !border-accent !bg-background transition-transform hover:scale-125"
        />
      ))}
    </div>
  );
}

const NODE_TYPES = { flowpilot: FlowPilotNode, stickyNote: StickyNoteNode };

export function WorkflowEditorPage() {
  const { workflowId } = useParams();
  const isNew = !workflowId || workflowId === 'new';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const theme = useAppStore((s) => s.theme);

  const [wfMeta, setWfMeta] = useState(DEFAULT_WORKFLOW);
  const [editingTitle, setEditingTitle] = useState(false);
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNodeId, setSelectedNodeId] = useState('trigger-1');
  const [paletteSearch, setPaletteSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState('all');
  const [expandedGroups, setExpandedGroups] = useState({
    triggers: true,
    actions: false,
    ai: false,
    data: false,
    flow: false,
    integrations: false,
  });
  const [inspectorTab, setInspectorTab] = useState('properties');
  const [validationResult, setValidationResult] = useState(null);
  const [simResult, setSimResult] = useState(null);
  const [nodeTestResult, setNodeTestResult] = useState(null);
  const [testingNode, setTestingNode] = useState(false);
  const [testInputJson, setTestInputJson] = useState('{}');
  const [statusLogs, setStatusLogs] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [editingNodeName, setEditingNodeName] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [clipboardNode, setClipboardNode] = useState(null);
  const [history, setHistory] = useState({ past: [], future: [] });

  const titleInputRef = useRef(null);
  const nodeNameInputRef = useRef(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  nodesRef.current = nodes;
  edgesRef.current = edges;

  const { setResourceContext } = useCopilotContext();

  const pushLog = useCallback((text, level = 'info') => {
    setStatusMsg(text);
    setStatusLogs((prev) => [
      { id: `${Date.now()}-${Math.random()}`, time: new Date().toLocaleTimeString(), text, level },
      ...prev.slice(0, 19),
    ]);
  }, []);

  const snapshotHistory = useCallback(() => {
    setIsDirty(true);
    setHistory((h) => ({
      past: [...h.past.slice(-19), { nodes: nodesRef.current, edges: edgesRef.current }],
      future: [],
    }));
  }, []);

  const handleDuplicateNode = useCallback(
    (nodeId) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target || target.type === 'stickyNote') return;
      snapshotHistory();
      const newId = `${target.data.nodeType.split('.')[0]}-${Date.now().toString().slice(-4)}`;
      setNodes((nds) => [
        ...nds,
        {
          ...target,
          id: newId,
          position: { x: target.position.x + 48, y: target.position.y + 64 },
          data: { ...target.data, label: `${target.data.label} (Copy)` },
        },
      ]);
      setSelectedNodeId(newId);
    },
    [setNodes, snapshotHistory]
  );

  const handleDeleteNode = useCallback(
    (nodeId) => {
      snapshotHistory();
      setNodes((nds) => nds.filter((n) => n.id !== nodeId));
      setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
      setSelectedNodeId((curr) => (curr === nodeId ? null : curr));
    },
    [setNodes, setEdges, snapshotHistory]
  );

  const handleToggleDisableNode = useCallback(
    (nodeId) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target || target.type === 'stickyNote') return;
      if (target.data?.nodeType?.startsWith('trigger.')) {
        pushLog('Trigger node cannot be disabled.', 'error');
        return;
      }
      snapshotHistory();
      const nextDisabled = !target.data?.disabled;
      setNodes((nds) =>
        nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, disabled: nextDisabled } } : n))
      );
      pushLog(
        `${nextDisabled ? 'Disabled' : 'Enabled'} "${target.data?.label || nodeId}".`,
        nextDisabled ? 'info' : 'success'
      );
    },
    [setNodes, snapshotHistory, pushLog]
  );

  const handleOpenReplaceNode = useCallback((nodeId) => {
    setSelectedNodeId(nodeId);
    setReplaceModalOpen(true);
  }, []);

  const handleUpdateNoteText = useCallback(
    (noteId, text) => {
      setIsDirty(true);
      setNodes((nds) => nds.map((n) => (n.id === noteId ? { ...n, data: { ...n.data, text } } : n)));
    },
    [setNodes]
  );

  const attachNodeCallbacks = useCallback(
    (list) =>
      list.map((n) =>
        n.type === 'stickyNote'
          ? {
              ...n,
              data: {
                ...n.data,
                onChangeText: handleUpdateNoteText,
                onDelete: handleDeleteNode,
              },
            }
          : {
              ...n,
              data: {
                ...n.data,
                onDuplicate: handleDuplicateNode,
                onDelete: handleDeleteNode,
                onToggleDisable: handleToggleDisableNode,
                onOpenReplace: handleOpenReplaceNode,
              },
            }
      ),
    [handleDuplicateNode, handleDeleteNode, handleToggleDisableNode, handleOpenReplaceNode, handleUpdateNoteText]
  );

  useEffect(() => {
    setResourceContext({
      workflowId: isNew ? null : workflowId,
      selectedNodeId: selectedNodeId || null,
    });
  }, [isNew, workflowId, selectedNodeId, setResourceContext]);

  const registry = useMemo(() => listNodeDefinitions(), []);

  const { data: loadedData } = useQuery({
    queryKey: ['workflow', workspaceId, workflowId],
    queryFn: () => apiRequest(`/workflows/${workflowId}`),
    enabled: !isNew && Boolean(workspaceId),
  });

  const { data: integrationsData } = useQuery({
    queryKey: ['integrations', workspaceId],
    queryFn: () => apiRequest('/integrations'),
    enabled: Boolean(workspaceId),
  });

  const { data: allWorkflowsData } = useQuery({
    queryKey: ['workflows', workspaceId],
    queryFn: () => apiRequest('/workflows'),
    enabled: Boolean(workspaceId),
  });

  useEffect(() => {
    const def = isNew ? DEFAULT_WORKFLOW : loadedData?.workflow?.definition;
    if (!def) return;
    setWfMeta(def);
    const flowNodes = (def.nodes || []).map((n, idx) => ({
      id: n.id,
      type: 'flowpilot',
      position: n.position || { x: 140 + idx * 260, y: 170 },
      data: {
        label: n.label || n.type,
        nodeType: n.type,
        config: n.config || {},
        version: n.version || 1,
        disabled: Boolean(n.disabled),
        notes: n.notes || '',
        timeoutMs: n.timeoutMs,
        continueOnError: Boolean(n.continueOnError),
        executeOnce: Boolean(n.executeOnce),
        retry: n.retry || { enabled: false, maxAttempts: 2, delayMs: 1000 },
      },
    }));
    const noteNodes = (def.notes || []).map((note) => ({
      id: note.id,
      type: 'stickyNote',
      position: note.position || { x: 160, y: 60 },
      data: { text: note.text || '' },
    }));
    const initialNodes = attachNodeCallbacks([...flowNodes, ...noteNodes]);
    setNodes(initialNodes);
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
    setSelectedNodeId(flowNodes[0]?.id || null);
    setHistory({ past: [], future: [] });
    setIsDirty(false);
    setNodeTestResult(null);
  }, [isNew, loadedData, setNodes, setEdges, attachNodeCallbacks]);

  const onConnect = useCallback(
    (params) => {
      snapshotHistory();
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
      );
    },
    [setEdges, snapshotHistory]
  );

  function handleUndo() {
    if (!history.past.length) return;
    const prev = history.past[history.past.length - 1];
    setHistory((h) => ({
      past: h.past.slice(0, -1),
      future: [{ nodes, edges }, ...h.future],
    }));
    setNodes(attachNodeCallbacks(prev.nodes));
    setEdges(prev.edges);
  }

  function handleRedo() {
    if (!history.future.length) return;
    const next = history.future[0];
    setHistory((h) => ({
      past: [...h.past, { nodes, edges }],
      future: h.future.slice(1),
    }));
    setNodes(attachNodeCallbacks(next.nodes));
    setEdges(next.edges);
  }

  function buildDefinitionFromCanvas() {
    const currentNodes = nodesRef.current?.length ? nodesRef.current : nodes;
    const currentEdges = edgesRef.current?.length ? edgesRef.current : edges;
    const flowNodes = currentNodes.filter((n) => n.type !== 'stickyNote');
    const noteNodes = currentNodes.filter((n) => n.type === 'stickyNote');
    const triggerNode = flowNodes.find((n) => n.data?.nodeType?.startsWith('trigger.')) || flowNodes[0];
    return {
      schemaVersion: '1.0',
      name: wfMeta.name || 'Untitled Workflow',
      description: wfMeta.description || '',
      folder: wfMeta.folder || 'General',
      tags: Array.isArray(wfMeta.tags) ? wfMeta.tags : [],
      trigger: { nodeId: triggerNode?.id || 'trigger-1' },
      variables: wfMeta.variables || {},
      nodes: flowNodes.map((n) => ({
        id: n.id,
        type: n.data.nodeType,
        version: n.data.version || 1,
        label: n.data.label,
        position: n.position,
        config: n.data.config || {},
        ...(n.data.disabled ? { disabled: true } : {}),
        ...(n.data.notes ? { notes: n.data.notes } : {}),
        ...(n.data.timeoutMs ? { timeoutMs: Number(n.data.timeoutMs) } : {}),
        ...(n.data.continueOnError ? { continueOnError: true } : {}),
        ...(n.data.executeOnce ? { executeOnce: true } : {}),
        ...(n.data.retry?.enabled ? { retry: n.data.retry } : {}),
      })),
      notes: noteNodes.map((n) => ({
        id: n.id,
        position: n.position,
        text: n.data?.text || '',
      })),
      edges: currentEdges.map((e) => ({
        id: e.id,
        source: e.source,
        sourcePort: e.sourceHandle || 'output',
        target: e.target,
        targetPort: e.targetHandle || 'input',
      })),
      settings: wfMeta.settings || DEFAULT_WORKFLOW.settings,
    };
  }

  function handleAddStickyNote() {
    snapshotHistory();
    const id = `note-${Date.now().toString().slice(-5)}`;
    setNodes((nds) =>
      attachNodeCallbacks([
        ...nds,
        {
          id,
          type: 'stickyNote',
          position: { x: 140 + (nds.length % 4) * 60, y: 70 },
          data: { text: '' },
        },
      ])
    );
  }

  function handleAutoLayout() {
    snapshotHistory();
    setNodes((nds) => attachNodeCallbacks(autoLayoutNodes(nds, edges)));
    pushLog('Auto-arranged workflow nodes topologically.', 'success');
  }

  function handleApplyNodeReplace({ nodeId, newType, newLabel, newConfig, portIssues }) {
    snapshotHistory();
    setNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              data: {
                ...n.data,
                nodeType: newType,
                label: newLabel,
                config: newConfig,
              },
            }
          : n
      )
    );
    if (portIssues?.length) {
      const fixMap = new Map(portIssues.map((p) => [p.edgeId, p.suggestedPort]));
      setEdges((eds) =>
        eds.map((e) =>
          fixMap.has(e.id)
            ? { ...e, sourceHandle: fixMap.get(e.id), label: fixMap.get(e.id) !== 'output' ? fixMap.get(e.id) : undefined }
            : e
        )
      );
    }
    pushLog(`Changed node to ${newType}.`, 'success');
  }

  async function handleTestSelectedNode() {
    if (!selectedNode || selectedNode.type === 'stickyNote') return;
    setTestingNode(true);
    setNodeTestResult(null);
    let parsedInput = {};
    try {
      parsedInput = JSON.parse(testInputJson || '{}');
    } catch {
      setNodeTestResult({ ok: false, error: 'Sample input JSON is invalid' });
      setTestingNode(false);
      return;
    }
    try {
      const payloadNode = {
        id: selectedNode.id,
        type: selectedNode.data.nodeType,
        label: selectedNode.data.label,
        config: selectedNode.data.config || {},
      };
      const res = await apiRequest(`/workflows/${isNew ? 'new' : workflowId}/nodes/${selectedNode.id}/test`, {
        method: 'POST',
        body: {
          node: payloadNode,
          context: {
            input: parsedInput,
            variables: wfMeta.variables || {},
            nodes: parsedInput.nodes || {},
            lastOutput: parsedInput.lastOutput ?? parsedInput,
          },
        },
      });
      setNodeTestResult(res);
      setNodes((nds) =>
        nds.map((n) =>
          n.id === selectedNode.id ? { ...n, data: { ...n.data, testStatus: res.ok ? 'passed' : 'failed' } } : n
        )
      );
      pushLog(res.ok ? `Step test passed in ${res.durationMs}ms.` : `Step test failed: ${res.error}`, res.ok ? 'success' : 'error');
    } catch (err) {
      setNodeTestResult({ ok: false, error: err.message });
      pushLog(`Step test error: ${err.message}`, 'error');
    } finally {
      setTestingNode(false);
    }
  }

  async function handleSave() {
    setBusy(true);
    setStatusMsg('');
    try {
      const definition = buildDefinitionFromCanvas();
      if (isNew) {
        const res = await apiRequest('/workflows', { method: 'POST', body: { definition } });
        setValidationResult(res.validation);
        setIsDirty(false);
        queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
        pushLog('Workflow draft created cleanly.', 'success');
        navigate(`/editor/${res.workflow.id}`, { replace: true });
      } else {
        const res = await apiRequest(`/workflows/${workflowId}`, {
          method: 'PATCH',
          body: { definition, changeSummary: 'Saved draft in Workflow Studio' },
        });
        setValidationResult(res.validation);
        setIsDirty(false);
        queryClient.invalidateQueries({ queryKey: ['workflow', workspaceId, workflowId] });
        queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
        pushLog(`Saved draft v${res.workflow.current_version}.`, 'success');
      }
    } catch (err) {
      pushLog(`Error: ${err.message}`, 'error');
      setInspectorTab('logs');
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish() {
    if (isNew) {
      await handleSave();
      return;
    }
    setBusy(true);
    try {
      if (isDirty) {
        const definition = buildDefinitionFromCanvas();
        await apiRequest(`/workflows/${workflowId}`, {
          method: 'PATCH',
          body: { definition, changeSummary: 'Saved before publishing' },
        });
        setIsDirty(false);
      }
      const res = await apiRequest(`/workflows/${workflowId}/publish`, { method: 'POST', body: {} });
      setValidationResult(res.validation);
      queryClient.invalidateQueries({ queryKey: ['workflow', workspaceId, workflowId] });
      queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
      pushLog(`Published v${res.workflow.published_version || res.workflow.current_version} live.`, 'success');
    } catch (err) {
      pushLog(`Publish error: ${err.message}`, 'error');
      setInspectorTab('logs');
    } finally {
      setBusy(false);
    }
  }

  function handleValidate() {
    if (!isNew && !loadedData?.workflow) {
      pushLog('Workflow is still loading...', 'info');
      return;
    }
    const def = buildDefinitionFromCanvas();
    const res = validateWorkflowDefinition(def);
    setValidationResult(res);
    pushLog(res.valid ? 'Validation passed with 0 errors.' : `Validation found ${res.errors?.length || 1} error(s).`, res.valid ? 'success' : 'error');
    if (!res.valid) setInspectorTab('logs');
  }

  async function handleSimulate() {
    if (isNew) {
      pushLog('Save workflow before simulating.', 'error');
      setInspectorTab('logs');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest(`/workflows/${workflowId}/simulate`, { method: 'POST', body: {} });
      setSimResult(res);
      pushLog(`Simulated ${res.steps?.length || 0} workflow steps.`, 'success');
      setInspectorTab('logs');
    } catch (err) {
      pushLog(`Error: ${err.message}`, 'error');
      setInspectorTab('logs');
    } finally {
      setBusy(false);
    }
  }

  async function handleExecute(mode) {
    if (isNew) {
      pushLog('Save workflow before running.', 'error');
      setInspectorTab('logs');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest(`/workflows/${workflowId}/${mode}`, { method: 'POST', body: {} });
      navigate(`/executions?runId=${res.run.id}`);
    } catch (err) {
      pushLog(`Error: ${err.message}`, 'error');
      setInspectorTab('logs');
    } finally {
      setBusy(false);
    }
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);
  const selectedReg = selectedNode ? getNodeDefinition(selectedNode.data?.nodeType) : null;
  const selectedMeta = selectedNode ? getNodeVisualMeta(selectedNode.data?.nodeType) : { icon: Play, tone: 'cyan' };
  const SelectedIcon = selectedMeta.icon;

  const groupedRegistry = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    return PALETTE_GROUPS.filter((group) => {
      if (quickFilter === 'triggers') return group.key === 'triggers';
      if (quickFilter === 'actions') return group.key === 'actions' || group.key === 'integrations';
      if (quickFilter === 'ai') return group.key === 'ai';
      if (quickFilter === 'flow') return group.key === 'flow' || group.key === 'data';
      return true;
    })
      .map((group) => {
        const items = registry.filter((reg) => {
          if (!group.categories.includes(reg.category)) return false;
          if (!q) return true;
          return (
            reg.displayName.toLowerCase().includes(q) ||
            reg.type.toLowerCase().includes(q) ||
            (reg.provider || '').toLowerCase().includes(q)
          );
        });
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  }, [registry, paletteSearch, quickFilter]);

  const isSearchingOrFiltered = Boolean(paletteSearch.trim()) || quickFilter !== 'all';
  const workflowStatus = loadedData?.workflow?.status || 'Draft';
  const workflowVersion = loadedData?.workflow?.current_version;
  const publishedVersion = loadedData?.workflow?.published_version;
  const upstreamNodes = useMemo(
    () => computeUpstreamNodes(selectedNodeId, nodes, edges),
    [selectedNodeId, nodes, edges]
  );
  const disableImpact = useMemo(() => {
    if (!selectedNode || selectedNode.type === 'stickyNote') return null;
    return analyzeNodeDisable({ definition: buildDefinitionFromCanvas(), nodeId: selectedNode.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId, nodes, edges]);

  useEffect(() => {
    function onKeyDown(e) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        handleRedo();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if (mod && e.key.toLowerCase() === 'd' && selectedNode && selectedNode.type !== 'stickyNote') {
        e.preventDefault();
        handleDuplicateNode(selectedNode.id);
      } else if (mod && e.key.toLowerCase() === 'c' && selectedNode && selectedNode.type !== 'stickyNote') {
        setClipboardNode(selectedNode);
        pushLog(`Copied "${selectedNode.data?.label || selectedNode.id}".`, 'info');
      } else if (mod && e.key.toLowerCase() === 'v' && clipboardNode) {
        e.preventDefault();
        snapshotHistory();
        const newId = `${clipboardNode.data.nodeType.split('.')[0]}-${Date.now().toString().slice(-4)}`;
        setNodes((nds) =>
          attachNodeCallbacks([
            ...nds,
            {
              ...clipboardNode,
              id: newId,
              position: { x: clipboardNode.position.x + 52, y: clipboardNode.position.y + 52 },
              data: { ...clipboardNode.data, label: `${clipboardNode.data.label} (Copy)` },
            },
          ])
        );
        setSelectedNodeId(newId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNode) {
        if (selectedNode.data?.nodeType?.startsWith('trigger.') && nodes.filter((n) => n.data?.nodeType?.startsWith('trigger.')).length <= 1) {
          return;
        }
        e.preventDefault();
        handleDeleteNode(selectedNode.id);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="flex h-[calc(100vh-5.5rem)] flex-col gap-3">
      {/* Studio Toolbar */}
      <div className="verity-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[var(--hairline-strong)] px-3.5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/35 bg-accent/15 text-accent">
            <LayoutGrid className="h-4 w-4" />
          </span>

          {editingTitle ? (
            <Input
              ref={titleInputRef}
              aria-label="Workflow name"
              value={wfMeta.name}
              onChange={(e) => {
                setIsDirty(true);
                setWfMeta((m) => ({ ...m, name: e.target.value }));
              }}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
              }}
              className="h-8 w-52 bg-background/80 text-sm font-semibold"
              autoFocus
            />
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditingTitle(true)}
                className="max-w-[220px] truncate text-sm font-semibold tracking-[-0.015em] text-foreground hover:text-accent"
              >
                {wfMeta.name || 'Untitled Workflow'}
              </button>
              <button
                type="button"
                aria-label="Rename workflow"
                onClick={() => setEditingTitle(true)}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <Badge dot variant={workflowStatus === 'active' ? 'success' : 'secondary'}>
            {workflowVersion ? `Draft v${workflowVersion}` : 'Draft'}
          </Badge>
          {publishedVersion && (
            <Badge variant="accent">Live v{publishedVersion}</Badge>
          )}
          {isDirty && (
            <Badge variant="warning">Unsaved</Badge>
          )}

          {statusMsg && (
            <span className="hidden font-mono text-[11px] text-accent xl:inline">{statusMsg}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="mr-1 flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!history.past.length}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-[var(--hairline)] hover:bg-white/[0.05] hover:text-foreground disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!history.future.length}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-[var(--hairline)] hover:bg-white/[0.05] hover:text-foreground disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleAutoLayout}
              title="Auto-Layout Canvas"
              aria-label="Auto-Layout Canvas"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-[var(--hairline)] hover:bg-white/[0.05] hover:text-foreground"
            >
              <Wand2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleAddStickyNote}
              title="Add Sticky Note"
              aria-label="Add Sticky Note"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-[var(--hairline)] hover:bg-white/[0.05] hover:text-amber-300"
            >
              <StickyNote className="h-3.5 w-3.5" />
            </button>
          </div>

          <Button variant="outline" size="sm" pill onClick={handleValidate} className="gap-1.5 bg-background/50">
            <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
            Validate
          </Button>
          <Button variant="outline" size="sm" pill onClick={handleSimulate} disabled={busy} className="gap-1.5 bg-background/50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5 text-muted-foreground" />}
            Simulate
          </Button>
          <Button variant="outline" size="sm" pill onClick={() => handleExecute('test')} disabled={busy} className="gap-1.5 bg-background/50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3 w-3 text-muted-foreground" />}
            Test Run
          </Button>
          <Button variant="outline" size="sm" pill onClick={handleSave} disabled={busy} className="gap-1.5 bg-background/50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5 text-muted-foreground" />}
            Save Draft
          </Button>
          <Button variant="outline" size="sm" pill onClick={handlePublish} disabled={busy} className="gap-1.5 border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20">
            <Rocket className="h-3.5 w-3.5" />
            Publish
          </Button>
          <Button
            size="sm"
            pill
            onClick={() => handleExecute('execute')}
            disabled={busy}
            className="gap-1.5 bg-accent px-4 font-semibold text-accent-foreground shadow-[0_0_24px_-4px_hsl(var(--accent)/0.55)] hover:bg-accent/90"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3 w-3 fill-current" />}
            Run Live
          </Button>

          <button
            type="button"
            onClick={() => setHistoryDrawerOpen(true)}
            title="Version History & Diff"
            aria-label="Version History"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--hairline)] text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            title="Workflow Settings & Schedule"
            aria-label="Workflow Settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--hairline)] text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
          >
            <Cog className="h-3.5 w-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              aria-label="Workflow options"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {headerMenuOpen && (
              <div className="verity-glass absolute right-0 top-10 z-30 w-44 rounded-xl border border-[var(--hairline-strong)] p-1 text-xs shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    snapshotHistory();
                    setNodes(attachNodeCallbacks(DEFAULT_WORKFLOW.nodes.map((n) => ({
                      id: n.id,
                      type: 'flowpilot',
                      position: n.position,
                      data: { label: n.label, nodeType: n.type, config: {}, version: 1 },
                    }))));
                    setEdges([]);
                    setSelectedNodeId('trigger-1');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-white/[0.06]"
                >
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Reset Canvas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setInspectorTab('logs');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-foreground hover:bg-white/[0.06]"
                >
                  <Terminal className="h-3.5 w-3.5 text-accent" />
                  Open Logs &amp; Validation
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3-Pane Editor Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[260px_1fr_310px]">
        {/* LEFT PANE: Node Library */}
        <div className="verity-card flex min-h-0 flex-col overflow-hidden rounded-2xl border-[var(--hairline-strong)] p-3.5">
          <div className="mb-3 flex items-center gap-2 px-0.5">
            <Layers className="h-4 w-4 text-accent" />
            <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">Node Library</h2>
          </div>

          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search workflow nodes"
              placeholder="Search nodes..."
              value={paletteSearch}
              onChange={(e) => setPaletteSearch(e.target.value)}
              className="h-8 bg-background/60 pl-8 text-xs"
            />
          </div>

          <div className="mb-3 flex flex-wrap gap-1">
            {QUICK_FILTERS.map((f) => {
              const active = quickFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setQuickFilter(f.key)}
                  className={`rounded-full border px-2.5 py-1 text-[10.5px] font-medium transition-all ${
                    active
                      ? 'border-accent/60 bg-accent/15 text-foreground shadow-[0_0_12px_-4px_hsl(var(--accent)/0.45)]'
                      : 'border-[var(--hairline)] bg-background/40 text-muted-foreground hover:border-[var(--hairline-strong)] hover:text-foreground'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
            {groupedRegistry.map((group) => {
              const GroupIcon = group.icon;
              const isExpanded = isSearchingOrFiltered || Boolean(expandedGroups[group.key]);

              return (
                <div key={group.key} className="border-b border-[var(--hairline)] pb-2 last:border-b-0">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                    }
                    className="flex w-full items-center justify-between rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-white/[0.03]"
                  >
                    <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                      <GroupIcon className="h-3.5 w-3.5 text-accent" />
                      {group.label}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-1.5 space-y-1.5">
                      {group.items.map((reg) => {
                        const { icon: ItemIcon, tone } = getNodeVisualMeta(reg.type);
                        const isActiveType = selectedNode?.data?.nodeType === reg.type;
                        return (
                          <button
                            key={reg.type}
                            type="button"
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData('application/flowpilot-node', reg.type)}
                            onClick={() => handleAddNode(reg.type)}
                            className={`group flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all ${
                              isActiveType
                                ? 'border-accent/60 bg-accent/[0.09] shadow-[0_0_18px_-6px_hsl(var(--accent)/0.45)]'
                                : 'border-[var(--hairline)] bg-background/55 hover:border-accent/40 hover:bg-white/[0.04]'
                            }`}
                          >
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${getToneClasses(tone)}`}
                            >
                              <ItemIcon className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-medium text-foreground">
                                {reg.displayName}
                              </div>
                              <div className="truncate font-mono text-[10px] text-muted-foreground">
                                {reg.type}
                              </div>
                            </div>
                            <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-accent" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* CENTER PANE: Interactive Visual Canvas */}
        <div
          className="relative min-h-[380px] overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-background"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const type = e.dataTransfer.getData('application/flowpilot-node');
            if (!type) return;
            const rect = e.currentTarget.getBoundingClientRect();
            handleAddNode(type, {
              x: Math.max(40, e.clientX - rect.left - 110),
              y: Math.max(40, e.clientY - rect.top - 32),
            });
          }}
        >
          {/* Ambient top horizon cyan glow matching FlowPilot theme */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32 bg-[radial-gradient(55%_85%_at_42%_0%,hsl(var(--accent)/0.16)_0%,transparent_72%)]"
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 800 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 w-full opacity-75"
          >
            <path
              d="M 0 110 Q 220 95 430 4 T 800 0"
              fill="none"
              stroke="hsl(var(--accent) / 0.5)"
              strokeWidth="1.5"
            />
          </svg>

          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            colorMode={theme}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={(conn) => isValidWorkflowConnection(conn, nodesRef.current)}
            selectionOnDrag
            multiSelectionKeyCode="Shift"
            onNodeClick={(_e, node) => {
              setSelectedNodeId(node.id);
              setEditingNodeName(false);
              setNodeTestResult(null);
            }}
            fitView
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={24}
              size={1.25}
              color={theme === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)'}
            />
            <Controls />
            <MiniMap
              maskColor={theme === 'dark' ? 'rgba(6,10,13,0.78)' : 'rgba(250,250,250,0.78)'}
              nodeColor="hsl(var(--accent))"
              pannable
              zoomable
            />
          </ReactFlow>
        </div>

        {/* RIGHT PANE: Parameters, Node Settings & Test/Logs Inspector */}
        <div className="verity-card flex min-h-0 flex-col overflow-hidden rounded-2xl border-[var(--hairline-strong)]">
          {/* Inspector Tabs */}
          <div className="grid shrink-0 grid-cols-3 border-b border-[var(--hairline)]">
            <button
              type="button"
              onClick={() => setInspectorTab('properties')}
              className={`flex items-center justify-center gap-1 border-b-2 px-2 py-3 text-[11px] font-medium transition-colors ${
                inspectorTab === 'properties'
                  ? 'border-accent text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Settings2 className={`h-3.5 w-3.5 ${inspectorTab === 'properties' ? 'text-accent' : ''}`} />
              Parameters
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('settings')}
              className={`flex items-center justify-center gap-1 border-b-2 px-2 py-3 text-[11px] font-medium transition-colors ${
                inspectorTab === 'settings'
                  ? 'border-accent text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Cog className={`h-3.5 w-3.5 ${inspectorTab === 'settings' ? 'text-accent' : ''}`} />
              Settings
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('logs')}
              className={`flex items-center justify-center gap-1 border-b-2 px-2 py-3 text-[11px] font-medium transition-colors ${
                inspectorTab === 'logs'
                  ? 'border-accent text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Terminal className={`h-3.5 w-3.5 ${inspectorTab === 'logs' ? 'text-accent' : ''}`} />
              Test &amp; Logs
              {(validationResult || simResult || nodeTestResult || statusLogs.length > 0) && (
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              )}
            </button>
          </div>

          {inspectorTab === 'properties' ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {selectedNode && selectedNode.type !== 'stickyNote' ? (
                <>
                  {/* Selected Node Identity Header */}
                  <div className="space-y-2.5 border-b border-[var(--hairline)] pb-4">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${getToneClasses(selectedMeta.tone)}`}
                        >
                          <SelectedIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          {editingNodeName ? (
                            <Input
                              ref={nodeNameInputRef}
                              value={selectedNode.data?.label || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setIsDirty(true);
                                setNodes((nds) =>
                                  nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: val } } : n))
                                );
                              }}
                              onBlur={() => setEditingNodeName(false)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') setEditingNodeName(false);
                              }}
                              className="h-7 text-xs font-semibold"
                              autoFocus
                            />
                          ) : (
                            <div className="truncate text-sm font-semibold text-foreground">
                              {selectedNode.data?.label || selectedReg?.displayName || selectedNode.data?.nodeType}
                            </div>
                          )}
                          <div className="truncate font-mono text-[10.5px] text-muted-foreground">
                            {selectedNode.data?.nodeType}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Edit node title"
                        onClick={() => setEditingNodeName(true)}
                        className="rounded-md p-1 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {selectedReg?.description && (
                      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                        {selectedReg.description}
                      </p>
                    )}
                    {!selectedNode.data?.nodeType?.startsWith('trigger.') && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setReplaceModalOpen(true)}
                          className="h-7 gap-1 px-2.5 text-[11px]"
                        >
                          <RefreshCw className="h-3 w-3 text-accent" />
                          Change App / Op
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleDisableNode(selectedNode.id)}
                          className={`h-7 gap-1 px-2.5 text-[11px] ${
                            selectedNode.data?.disabled ? 'border-amber-500/45 text-amber-300' : ''
                          }`}
                        >
                          <Ban className="h-3 w-3" />
                          {selectedNode.data?.disabled ? 'Enable' : 'Disable'}
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Configuration Section */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>Configuration</span>
                    </div>

                    <NodeSchemaInspector
                      embedded
                      selectedNode={selectedNode}
                      integrations={integrationsData?.integrations || []}
                      upstreamNodes={upstreamNodes}
                      onChangeLabel={(val) => {
                        setIsDirty(true);
                        setNodes((nds) =>
                          nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: val } } : n))
                        );
                      }}
                      onChangeConfig={(parsed) => {
                        setIsDirty(true);
                        setNodes((nds) =>
                          nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, config: parsed } } : n))
                        );
                      }}
                    />
                  </div>

                  {/* Contextual Tip Card */}
                  <div className="rounded-xl border border-accent/25 bg-accent/[0.06] p-3.5">
                    <div className="flex items-center gap-1.5 font-medium text-accent">
                      <Info className="h-3.5 w-3.5 shrink-0" />
                      <span>Tip</span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-foreground-secondary">
                      {getNodeTip(selectedNode.data?.nodeType, selectedReg)}
                    </p>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-[var(--hairline)] bg-background/50 p-4 text-center text-muted-foreground">
                  Select a workflow node on the canvas to configure its parameters.
                </div>
              )}
            </div>
          ) : inspectorTab === 'settings' ? (
            <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-xs">
              {selectedNode && selectedNode.type !== 'stickyNote' ? (
                <>
                  <div className="border-b border-[var(--hairline)] pb-2.5">
                    <div className="font-semibold text-foreground">{selectedNode.data?.label || selectedNode.id}</div>
                    <p className="text-[11px] text-muted-foreground">Node execution resilience, retries, timeout, and notes</p>
                  </div>

                  {!selectedNode.data?.nodeType?.startsWith('trigger.') && (
                    <div className="space-y-2 rounded-xl border border-[var(--hairline)] bg-surface/50 p-3">
                      <label className="flex cursor-pointer items-center justify-between">
                        <span className="font-medium">Disable (Bypass) Node</span>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedNode.data?.disabled)}
                          onChange={() => handleToggleDisableNode(selectedNode.id)}
                          className="h-4 w-4 accent-amber-400"
                        />
                      </label>
                      {disableImpact?.reason && (
                        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-[10.5px] text-amber-200">
                          {disableImpact.reason}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-2.5 rounded-xl border border-[var(--hairline)] bg-surface/50 p-3">
                    <label className="flex cursor-pointer items-center justify-between">
                      <span className="font-medium">Retry on Failure</span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.data?.retry?.enabled)}
                        onChange={(e) => {
                          setIsDirty(true);
                          setNodes((nds) =>
                            nds.map((n) =>
                              n.id === selectedNode.id
                                ? {
                                    ...n,
                                    data: {
                                      ...n.data,
                                      retry: {
                                        maxAttempts: 2,
                                        delayMs: 1000,
                                        ...(n.data.retry || {}),
                                        enabled: e.target.checked,
                                      },
                                    },
                                  }
                                : n
                            )
                          );
                        }}
                        className="h-4 w-4 accent-cyan-400"
                      />
                    </label>
                    {selectedNode.data?.retry?.enabled && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="text-[10px] text-muted-foreground">Max Attempts</label>
                          <Input
                            type="number"
                            min={1}
                            max={10}
                            value={selectedNode.data?.retry?.maxAttempts ?? 2}
                            onChange={(e) => {
                              const maxAttempts = Number(e.target.value) || 1;
                              setIsDirty(true);
                              setNodes((nds) =>
                                nds.map((n) =>
                                  n.id === selectedNode.id
                                    ? { ...n, data: { ...n.data, retry: { ...(n.data.retry || {}), enabled: true, maxAttempts } } }
                                    : n
                                )
                              );
                            }}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-muted-foreground">Delay (ms)</label>
                          <Input
                            type="number"
                            min={100}
                            max={60000}
                            value={selectedNode.data?.retry?.delayMs ?? 1000}
                            onChange={(e) => {
                              const delayMs = Number(e.target.value) || 1000;
                              setIsDirty(true);
                              setNodes((nds) =>
                                nds.map((n) =>
                                  n.id === selectedNode.id
                                    ? { ...n, data: { ...n.data, retry: { ...(n.data.retry || {}), enabled: true, delayMs } } }
                                    : n
                                )
                              );
                            }}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Timeout Override (ms)</label>
                    <Input
                      type="number"
                      min={1000}
                      max={300000}
                      placeholder="Default (30000 ms)"
                      value={selectedNode.data?.timeoutMs ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setIsDirty(true);
                        setNodes((nds) =>
                          nds.map((n) =>
                            n.id === selectedNode.id
                              ? { ...n, data: { ...n.data, timeoutMs: raw ? Number(raw) : undefined } }
                              : n
                          )
                        );
                      }}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--hairline)] bg-surface/40 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.data?.continueOnError)}
                        onChange={(e) => {
                          setIsDirty(true);
                          setNodes((nds) =>
                            nds.map((n) =>
                              n.id === selectedNode.id
                                ? { ...n, data: { ...n.data, continueOnError: e.target.checked } }
                                : n
                            )
                          );
                        }}
                        className="accent-cyan-400"
                      />
                      <span>Continue workflow if this node errors</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--hairline)] bg-surface/40 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.data?.executeOnce)}
                        onChange={(e) => {
                          setIsDirty(true);
                          setNodes((nds) =>
                            nds.map((n) =>
                              n.id === selectedNode.id
                                ? { ...n, data: { ...n.data, executeOnce: e.target.checked } }
                                : n
                            )
                          );
                        }}
                        className="accent-cyan-400"
                      />
                      <span>Execute once across loops</span>
                    </label>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Node Notes</label>
                    <textarea
                      rows={3}
                      value={selectedNode.data?.notes || ''}
                      onChange={(e) => {
                        const notes = e.target.value;
                        setIsDirty(true);
                        setNodes((nds) =>
                          nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, notes } } : n))
                        );
                      }}
                      placeholder="Document assumptions, credential notes, or owner..."
                      className="w-full rounded-lg border border-[var(--hairline-strong)] bg-background/80 p-2 text-xs text-foreground"
                    />
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-[var(--hairline)] bg-background/50 p-4 text-center text-muted-foreground">
                  Select a workflow node to configure execution settings.
                </div>
              )}
            </div>
          ) : (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {selectedNode && selectedNode.type !== 'stickyNote' && (
                <div className="space-y-2 rounded-xl border border-[var(--hairline-strong)] bg-surface/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">Single-Node Test</span>
                    <Button
                      type="button"
                      size="sm"
                      disabled={testingNode}
                      onClick={handleTestSelectedNode}
                      className="h-7 px-2.5 text-[11px]"
                    >
                      {testingNode ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                      Test Step
                    </Button>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground">Sample Context Input (JSON)</label>
                    <textarea
                      rows={2}
                      value={testInputJson}
                      onChange={(e) => setTestInputJson(e.target.value)}
                      className="w-full rounded-md border border-[var(--hairline)] bg-background/80 p-1.5 font-mono text-[10px]"
                    />
                  </div>
                  {nodeTestResult && (
                    <div className="space-y-1">
                      <div className={`font-mono text-[10.5px] ${nodeTestResult.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                        {nodeTestResult.ok
                          ? `Passed (${nodeTestResult.durationMs}ms · port: ${nodeTestResult.selectedPort || 'output'})`
                          : `Failed: ${nodeTestResult.error}`}
                      </div>
                      {nodeTestResult.output !== undefined && (
                        <pre className="max-h-48 overflow-auto rounded-lg border border-[var(--hairline)] bg-background/90 p-2 font-mono text-[10px] text-foreground-secondary">
                          {JSON.stringify(nodeTestResult.output, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}
              {validationResult && (
                <div className="rounded-xl border border-[var(--hairline)] bg-background/60 p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <CheckCircle2
                      className={`h-4 w-4 ${validationResult.valid ? 'text-emerald-400' : 'text-red-400'}`}
                    />
                    <span>Validation: {validationResult.valid ? 'Passed' : 'Failed'}</span>
                  </div>
                  {validationResult.errors?.map((err, i) => (
                    <p key={i} className="mt-1.5 text-[11px] text-red-400">• {err.message}</p>
                  ))}
                  {validationResult.warnings?.map((w, i) => (
                    <p key={i} className="mt-1.5 text-[11px] text-amber-400">• {w.message}</p>
                  ))}
                </div>
              )}

              {simResult && (
                <div className="rounded-xl border border-[var(--hairline)] bg-background/60 p-3.5">
                  <div className="verity-eyebrow mb-2 text-[10px]">Simulation Output</div>
                  <pre className="max-h-60 overflow-auto rounded-lg border border-[var(--hairline)] bg-background/90 p-2.5 font-mono text-[10px] leading-relaxed text-foreground-secondary">
                    {JSON.stringify(simResult.steps, null, 2)}
                  </pre>
                </div>
              )}

              <div className="space-y-2">
                <div className="verity-eyebrow text-[10px]">Activity Logs</div>
                {statusLogs.length > 0 ? (
                  <ul className="space-y-1.5">
                    {statusLogs.map((entry) => (
                      <li
                        key={entry.id}
                        className="rounded-lg border border-[var(--hairline)] bg-background/50 px-3 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={
                              entry.level === 'error'
                                ? 'text-red-400'
                                : entry.level === 'success'
                                  ? 'text-emerald-400'
                                  : 'text-foreground'
                            }
                          >
                            {entry.text}
                          </span>
                          <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">
                            {entry.time}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-[var(--hairline)] bg-background/40 p-3.5 text-[11px] text-muted-foreground">
                    Run Validate, Simulate, or Save Version to view studio logs here.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <NodeReplaceModal
        open={replaceModalOpen}
        onClose={() => setReplaceModalOpen(false)}
        workflowId={isNew ? 'new' : workflowId}
        definition={buildDefinitionFromCanvas()}
        selectedNode={selectedNode}
        integrations={integrationsData?.integrations || []}
        onApply={handleApplyNodeReplace}
      />

      <WorkflowSettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        workflowId={isNew ? 'new' : workflowId}
        workflowName={wfMeta.name}
        description={wfMeta.description}
        folder={loadedData?.workflow?.folder || wfMeta.folder || 'General'}
        tags={loadedData?.workflow?.tags_json || wfMeta.tags || []}
        settings={wfMeta.settings || {}}
        triggerConfig={
          nodes.find((n) => n.data?.nodeType === 'trigger.schedule')?.data?.config || null
        }
        isScheduled={nodes.some((n) => n.data?.nodeType === 'trigger.schedule')}
        workflows={allWorkflowsData?.workflows || []}
        onApplied={({ workflow, localPayload }) => {
          if (workflow) {
            queryClient.invalidateQueries({ queryKey: ['workflow', workspaceId, workflowId] });
            queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
            pushLog('Updated workflow settings & schedule cleanly.', 'success');
          } else if (localPayload) {
            setIsDirty(true);
            setWfMeta((m) => ({
              ...m,
              name: localPayload.name,
              description: localPayload.description,
              folder: localPayload.folder,
              tags: localPayload.tags,
              settings: localPayload.settings,
            }));
            pushLog('Updated local draft settings.', 'info');
          }
        }}
      />

      <VersionHistoryDrawer
        open={historyDrawerOpen}
        onClose={() => setHistoryDrawerOpen(false)}
        workflowId={isNew ? 'new' : workflowId}
        currentVersion={workflowVersion}
        publishedVersion={publishedVersion}
        onRestored={(restoredWf) => {
          queryClient.invalidateQueries({ queryKey: ['workflow', workspaceId, workflowId] });
          pushLog(`Restored checkpoint cleanly as v${restoredWf.current_version}.`, 'success');
        }}
      />
    </div>
  );
}
