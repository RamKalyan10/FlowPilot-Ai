import { getNodeDefinition } from '@flowpilot/contracts';

/**
 * Computes topological X/Y coordinates for workflow nodes from triggers downstream.
 */
export function autoLayoutNodes(nodes = [], edges = []) {
  if (!nodes.length) return nodes;
  const inDegree = new Map();
  const adj = new Map();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    if (adj.has(e.source) && inDegree.has(e.target)) {
      adj.get(e.source).push(e.target);
      inDegree.set(e.target, inDegree.get(e.target) + 1);
    }
  }

  const level = new Map();
  const queue = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) || 0) === 0 || n.data?.nodeType?.startsWith('trigger.')) {
      level.set(n.id, 0);
      queue.push(n.id);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift();
    const curLvl = level.get(cur) || 0;
    for (const next of adj.get(cur) || []) {
      const nextLvl = Math.max(level.get(next) || 0, curLvl + 1);
      level.set(next, nextLvl);
      inDegree.set(next, inDegree.get(next) - 1);
      if (inDegree.get(next) <= 0) {
        queue.push(next);
      }
    }
  }

  // Fallback for disconnected cycles
  let maxLvl = 0;
  for (const n of nodes) {
    if (!level.has(n.id)) level.set(n.id, 0);
    maxLvl = Math.max(maxLvl, level.get(n.id));
  }

  const buckets = new Map();
  for (const n of nodes) {
    const lvl = level.get(n.id) ?? maxLvl;
    if (!buckets.has(lvl)) buckets.set(lvl, []);
    buckets.get(lvl).push(n.id);
  }

  const posMap = new Map();
  for (const [lvl, ids] of buckets.entries()) {
    const totalHeight = (ids.length - 1) * 150;
    const startY = Math.max(80, 260 - totalHeight / 2);
    ids.forEach((id, idx) => {
      posMap.set(id, { x: 80 + lvl * 310, y: startY + idx * 150 });
    });
  }

  return nodes.map((n) => (n.type === 'stickyNote' ? n : { ...n, position: posMap.get(n.id) || n.position }));
}

/**
 * Returns ordered upstream nodes reachable backwards from targetNodeId.
 */
export function computeUpstreamNodes(targetNodeId, nodes = [], edges = []) {
  if (!targetNodeId) return [];
  const revAdj = new Map();
  for (const e of edges) {
    if (!revAdj.has(e.target)) revAdj.set(e.target, []);
    revAdj.get(e.target).push(e.source);
  }
  const visited = new Set();
  const stack = [...(revAdj.get(targetNodeId) || [])];
  while (stack.length > 0) {
    const cur = stack.shift();
    if (visited.has(cur) || cur === targetNodeId) continue;
    visited.add(cur);
    for (const parent of revAdj.get(cur) || []) {
      if (!visited.has(parent)) stack.push(parent);
    }
  }
  return nodes.filter((n) => visited.has(n.id) && n.type !== 'stickyNote');
}

/**
 * Validates React Flow connections against FlowPilot port contracts.
 */
export function isValidWorkflowConnection(connection, nodes = []) {
  if (!connection?.source || !connection?.target) return false;
  if (connection.source === connection.target) return false;
  const srcNode = nodes.find((n) => n.id === connection.source);
  const tgtNode = nodes.find((n) => n.id === connection.target);
  if (!srcNode || !tgtNode) return false;
  if (tgtNode.data?.nodeType?.startsWith('trigger.')) return false;

  const srcReg = getNodeDefinition(srcNode.data?.nodeType);
  const tgtReg = getNodeDefinition(tgtNode.data?.nodeType);
  const srcPort = connection.sourceHandle || 'output';
  const tgtPort = connection.targetHandle || 'input';

  if (srcReg?.outputPorts?.length) {
    const okSrc = srcReg.outputPorts.some((p) => p.name === srcPort);
    if (!okSrc) return false;
  }
  if (tgtReg?.inputPorts?.length) {
    const okTgt = tgtReg.inputPorts.some((p) => p.name === tgtPort);
    if (!okTgt) return false;
  }
  return true;
}
