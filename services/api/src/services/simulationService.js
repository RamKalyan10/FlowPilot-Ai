import { validateWorkflowDefinition, getNodeDefinition } from '@flowpilot/contracts';

/**
 * Runs an isolated deterministic simulation of a workflow using explicit fixtures.
 * Never performs external network or integration side effects.
 */
export function simulateWorkflow(definition, fixtures = {}) {
  const validation = validateWorkflowDefinition(definition);
  if (!validation.valid) {
    return {
      mode: 'simulation',
      simulated: true,
      valid: false,
      validation,
      steps: [],
      finalOutput: null,
    };
  }

  const nodeMap = new Map(definition.nodes.map((n) => [n.id, n]));
  const outEdges = new Map();
  for (const e of definition.edges) {
    if (!outEdges.has(e.source)) outEdges.set(e.source, []);
    outEdges.get(e.source).push(e);
  }

  const steps = [];
  const queue = [definition.trigger.nodeId];
  const visited = new Set();
  const outputs = {};

  while (queue.length > 0) {
    const nodeId = queue.shift();
    if (visited.has(nodeId)) continue;
    visited.add(nodeId);

    const node = nodeMap.get(nodeId);
    const reg = getNodeDefinition(node.type);
    const fixtureOutput = fixtures[nodeId] ?? {
      simulated: true,
      nodeType: node.type,
      sample: `Simulated output for ${reg?.displayName || node.type}`,
    };

    outputs[nodeId] = fixtureOutput;
    steps.push({
      nodeId,
      type: node.type,
      label: node.label || reg?.displayName || node.type,
      status: 'completed',
      simulated: true,
      requiresApproval: reg?.riskCategory && reg.riskCategory !== 'read_only',
      output: fixtureOutput,
    });

    for (const edge of outEdges.get(nodeId) || []) {
      queue.push(edge.target);
    }
  }

  return {
    mode: 'simulation',
    simulated: true,
    valid: true,
    validation,
    steps,
    outputs,
  };
}
