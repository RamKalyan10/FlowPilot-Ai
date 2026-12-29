import { getNodeDefinition } from './nodeRegistry.js';

function collectNodeReferences(definition, targetNodeId) {
  const refs = [];
  const pattern = new RegExp(`nodes\\.${targetNodeId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\.output\\.([a-zA-Z0-9_.-]+))?`, 'g');
  for (const node of definition?.nodes || []) {
    if (node.id === targetNodeId) continue;
    const raw = JSON.stringify(node.config || {});
    let m;
    while ((m = pattern.exec(raw)) !== null) {
      refs.push({
        nodeId: node.id,
        label: node.label || node.id,
        nodeType: node.type,
        fieldPath: m[1] || '',
      });
    }
  }
  return refs;
}

/**
 * Analyzes compatibility when replacing an existing node's application or operation.
 */
export function analyzeNodeReplacement({ definition, nodeId, newType }) {
  const node = (definition?.nodes || []).find((n) => n.id === nodeId);
  const oldReg = node ? getNodeDefinition(node.type) : null;
  const newReg = getNodeDefinition(newType);

  if (!node || !newReg) {
    return {
      ok: false,
      error: !node ? `Node "${nodeId}" not found` : `Unknown target node type "${newType}"`,
      compatibleConfig: {},
      preservedKeys: [],
      droppedKeys: [],
      missingRequired: [],
      portIssues: [],
      affectedDownstream: [],
    };
  }

  const newProps = newReg.configSchema?.properties || {};
  const newRequired = newReg.configSchema?.required || [];
  const oldConfig = node.config || {};
  const compatibleConfig = {};
  const preservedKeys = [];
  const droppedKeys = [];

  for (const [key, val] of Object.entries(oldConfig)) {
    if (key in newProps) {
      compatibleConfig[key] = val;
      preservedKeys.push(key);
    } else {
      droppedKeys.push(key);
    }
  }

  const missingRequired = newRequired.filter((reqKey) => {
    const val = compatibleConfig[reqKey];
    return val === undefined || val === null || val === '';
  });

  const newOutputPortSet = new Set((newReg.outputPorts || [{ name: 'output' }]).map((p) => p.name));
  const portIssues = [];
  for (const edge of definition?.edges || []) {
    if (edge.source === nodeId && !newOutputPortSet.has(edge.sourcePort)) {
      portIssues.push({
        edgeId: edge.id,
        target: edge.target,
        oldPort: edge.sourcePort,
        suggestedPort: [...newOutputPortSet][0] || 'output',
      });
    }
  }

  const refs = collectNodeReferences(definition, nodeId);
  const newOutputFields = new Set(Object.keys(newReg.outputSchema?.properties || {}));
  const affectedDownstream = refs.map((r) => {
    const rootField = r.fieldPath ? r.fieldPath.split('.')[0] : '';
    const fieldLikelyBroken =
      Boolean(rootField) &&
      newOutputFields.size > 0 &&
      !newOutputFields.has(rootField);
    return {
      ...r,
      compatible: !fieldLikelyBroken,
      suggestion: fieldLikelyBroken
        ? `Verify {{nodes.${nodeId}.output.${r.fieldPath}}} in "${r.label}" against ${newReg.displayName} outputs`
        : null,
    };
  });

  return {
    ok: true,
    oldType: node.type,
    newType,
    oldProvider: oldReg?.provider || null,
    newProvider: newReg.provider || null,
    providerChanged: (oldReg?.provider || null) !== (newReg.provider || null),
    compatibleConfig,
    preservedKeys,
    droppedKeys,
    missingRequired,
    portIssues,
    affectedDownstream,
  };
}

/**
 * Checks downstream impact of disabling/bypassing a node.
 */
export function analyzeNodeDisable({ definition, nodeId }) {
  const node = (definition?.nodes || []).find((n) => n.id === nodeId);
  if (!node) return { canDisable: false, reason: 'Node not found', affectedDownstream: [] };
  if (definition?.trigger?.nodeId === nodeId || node.type?.startsWith('trigger.')) {
    return { canDisable: false, reason: 'Trigger node cannot be disabled', affectedDownstream: [] };
  }
  const refs = collectNodeReferences(definition, nodeId);
  return {
    canDisable: true,
    reason: refs.length > 0 ? `${refs.length} downstream node reference(s) depend on "${node.label || nodeId}" output` : null,
    affectedDownstream: refs,
  };
}

/**
 * Computes structured graph diff between two workflow definitions (used for version comparison and AI proposals).
 */
export function computeWorkflowDiff(oldDef = {}, newDef = {}) {
  const oldNodes = new Map((oldDef.nodes || []).map((n) => [n.id, n]));
  const newNodes = new Map((newDef.nodes || []).map((n) => [n.id, n]));

  const addedNodes = [];
  const removedNodes = [];
  const modifiedNodes = [];

  for (const [id, n] of newNodes.entries()) {
    if (!oldNodes.has(id)) {
      addedNodes.push({ id, type: n.type, label: n.label || n.type });
    } else {
      const prev = oldNodes.get(id);
      const changedFields = [];
      if (prev.type !== n.type) changedFields.push('type');
      if ((prev.label || '') !== (n.label || '')) changedFields.push('label');
      if (Boolean(prev.disabled) !== Boolean(n.disabled)) changedFields.push('disabled');
      if (JSON.stringify(prev.config || {}) !== JSON.stringify(n.config || {})) changedFields.push('config');
      if (JSON.stringify(prev.retry || {}) !== JSON.stringify(n.retry || {})) changedFields.push('retry');
      if (changedFields.length > 0) {
        modifiedNodes.push({ id, type: n.type, oldType: prev.type, label: n.label || n.type, changedFields });
      }
    }
  }

  for (const [id, prev] of oldNodes.entries()) {
    if (!newNodes.has(id)) {
      removedNodes.push({ id, type: prev.type, label: prev.label || prev.type });
    }
  }

  const edgeKey = (e) => `${e.source}:${e.sourcePort}->${e.target}:${e.targetPort}`;
  const oldEdges = new Map((oldDef.edges || []).map((e) => [edgeKey(e), e]));
  const newEdges = new Map((newDef.edges || []).map((e) => [edgeKey(e), e]));

  const addedEdges = [];
  const removedEdges = [];
  for (const [k, e] of newEdges.entries()) {
    if (!oldEdges.has(k)) addedEdges.push(e);
  }
  for (const [k, e] of oldEdges.entries()) {
    if (!newEdges.has(k)) removedEdges.push(e);
  }

  const settingsChanged = JSON.stringify(oldDef.settings || {}) !== JSON.stringify(newDef.settings || {});

  return {
    addedNodes,
    removedNodes,
    modifiedNodes,
    addedEdges,
    removedEdges,
    settingsChanged,
    hasChanges:
      addedNodes.length > 0 ||
      removedNodes.length > 0 ||
      modifiedNodes.length > 0 ||
      addedEdges.length > 0 ||
      removedEdges.length > 0 ||
      settingsChanged,
  };
}
