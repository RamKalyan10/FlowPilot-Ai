import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import workflowSchema from '../schemas/workflow.schema.json' with { type: 'json' };
import { getNodeDefinition } from './nodeRegistry.js';

const ajv = new Ajv({ allErrors: true, useDefaults: true });
addFormats(ajv);
const validateWorkflowSchema = ajv.compile(workflowSchema);

/**
 * Deterministically validates a FlowPilot workflow definition.
 * Checks JSON Schema, node registry membership, trigger validity,
 * edge/port compatibility, acyclicity, and reachability.
 *
 * @param {object} definition
 * @returns {{ valid: boolean, errors: Array<{ code: string, path: string, message: string }>, warnings: Array<{ code: string, path: string, message: string }> }}
 */
export function validateWorkflowDefinition(definition) {
  const errors = [];
  const warnings = [];

  if (!definition || typeof definition !== 'object') {
    return {
      valid: false,
      errors: [{ code: 'INVALID_PAYLOAD', path: '', message: 'Workflow definition must be an object.' }],
      warnings,
    };
  }

  const schemaOk = validateWorkflowSchema(definition);
  if (!schemaOk && validateWorkflowSchema.errors) {
    for (const err of validateWorkflowSchema.errors) {
      errors.push({
        code: 'SCHEMA_ERROR',
        path: err.instancePath || '/',
        message: `${err.instancePath || 'root'} ${err.message}`,
      });
    }
    return { valid: false, errors, warnings };
  }

  // 1. Node ID uniqueness & registry check
  const nodeMap = new Map();
  for (let i = 0; i < definition.nodes.length; i++) {
    const node = definition.nodes[i];
    if (nodeMap.has(node.id)) {
      errors.push({
        code: 'DUPLICATE_NODE_ID',
        path: `/nodes/${i}/id`,
        message: `Duplicate node ID "${node.id}".`,
      });
      continue;
    }
    nodeMap.set(node.id, node);

    const reg = getNodeDefinition(node.type);
    if (!reg) {
      errors.push({
        code: 'UNKNOWN_NODE_TYPE',
        path: `/nodes/${i}/type`,
        message: `Unknown node type "${node.type}".`,
      });
      continue;
    }

    if (node.version !== reg.version) {
      errors.push({
        code: 'UNSUPPORTED_NODE_VERSION',
        path: `/nodes/${i}/version`,
        message: `Node "${node.id}" uses version ${node.version}, expected ${reg.version}.`,
      });
    }

    if (reg.configSchema) {
      const validateConfig = ajv.compile(reg.configSchema);
      if (!validateConfig(node.config || {})) {
        for (const cerr of validateConfig.errors || []) {
          errors.push({
            code: 'INVALID_NODE_CONFIG',
            path: `/nodes/${i}/config${cerr.instancePath}`,
            message: `Node "${node.id}" config ${cerr.instancePath || ''} ${cerr.message}`.trim(),
          });
        }
      }
    }
  }

  // 2. Trigger validity
  const triggerNode = nodeMap.get(definition.trigger.nodeId);
  if (!triggerNode) {
    errors.push({
      code: 'MISSING_TRIGGER_NODE',
      path: '/trigger/nodeId',
      message: `Trigger node "${definition.trigger.nodeId}" does not exist in nodes.`,
    });
  } else {
    const triggerReg = getNodeDefinition(triggerNode.type);
    if (!triggerReg || triggerReg.category !== 'trigger') {
      errors.push({
        code: 'INVALID_TRIGGER_TYPE',
        path: '/trigger/nodeId',
        message: `Trigger node "${triggerNode.id}" (${triggerNode.type}) is not a trigger type.`,
      });
    } else if (triggerNode.disabled) {
      errors.push({
        code: 'DISABLED_TRIGGER_NODE',
        path: '/trigger/nodeId',
        message: `Trigger node "${triggerNode.id}" cannot be disabled.`,
      });
    }
  }

  // Warn if a disabled node is explicitly referenced by downstream nodes
  for (const node of definition.nodes || []) {
    if (!node.disabled) continue;
    const refNeedle = `nodes.${node.id}.`;
    const dependents = (definition.nodes || []).filter(
      (other) => other.id !== node.id && !other.disabled && JSON.stringify(other.config || {}).includes(refNeedle)
    );
    if (dependents.length > 0) {
      warnings.push({
        code: 'DISABLED_NODE_REFERENCED',
        path: `/nodes`,
        message: `Disabled node "${node.id}" is referenced by ${dependents.map((d) => d.id).join(', ')}.`,
      });
    }
  }

  // 3. Edge & port compatibility
  const edgeIds = new Set();
  const adjacency = new Map();
  for (const id of nodeMap.keys()) {
    adjacency.set(id, []);
  }

  for (let i = 0; i < definition.edges.length; i++) {
    const edge = definition.edges[i];
    if (edgeIds.has(edge.id)) {
      errors.push({
        code: 'DUPLICATE_EDGE_ID',
        path: `/edges/${i}/id`,
        message: `Duplicate edge ID "${edge.id}".`,
      });
    }
    edgeIds.add(edge.id);

    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src) {
      errors.push({
        code: 'MISSING_EDGE_SOURCE',
        path: `/edges/${i}/source`,
        message: `Edge "${edge.id}" references missing source node "${edge.source}".`,
      });
    }
    if (!tgt) {
      errors.push({
        code: 'MISSING_EDGE_TARGET',
        path: `/edges/${i}/target`,
        message: `Edge "${edge.id}" references missing target node "${edge.target}".`,
      });
    }
    if (src && tgt) {
      if (src.id === tgt.id) {
        errors.push({
          code: 'SELF_LOOP',
          path: `/edges/${i}`,
          message: `Edge "${edge.id}" creates a self-loop on "${src.id}".`,
        });
      }
      const srcReg = getNodeDefinition(src.type);
      const tgtReg = getNodeDefinition(tgt.type);
      if (srcReg && !srcReg.outputPorts.some((p) => p.name === edge.sourcePort)) {
        errors.push({
          code: 'INVALID_SOURCE_PORT',
          path: `/edges/${i}/sourcePort`,
          message: `Node "${src.id}" (${src.type}) has no output port "${edge.sourcePort}".`,
        });
      }
      if (tgtReg && !tgtReg.inputPorts.some((p) => p.name === edge.targetPort)) {
        errors.push({
          code: 'INVALID_TARGET_PORT',
          path: `/edges/${i}/targetPort`,
          message: `Node "${tgt.id}" (${tgt.type}) has no input port "${edge.targetPort}".`,
        });
      }
      adjacency.get(src.id).push(tgt.id);
    }
  }

  // 4. Cycle detection (DFS 3-color)
  const color = new Map(); // 0=white, 1=gray, 2=black
  for (const id of nodeMap.keys()) color.set(id, 0);

  function hasCycle(nodeId) {
    color.set(nodeId, 1);
    for (const nextId of adjacency.get(nodeId) || []) {
      const c = color.get(nextId);
      if (c === 1) return true;
      if (c === 0 && hasCycle(nextId)) return true;
    }
    color.set(nodeId, 2);
    return false;
  }

  for (const id of nodeMap.keys()) {
    if (color.get(id) === 0 && hasCycle(id)) {
      errors.push({
        code: 'CYCLE_DETECTED',
        path: '/edges',
        message: 'Workflow graph contains a cycle. Use explicit logic.loop nodes for bounded iteration.',
      });
      break;
    }
  }

  // 5. Reachability from trigger
  if (triggerNode) {
    const visited = new Set();
    const queue = [triggerNode.id];
    while (queue.length > 0) {
      const curr = queue.shift();
      if (visited.has(curr)) continue;
      visited.add(curr);
      for (const nextId of adjacency.get(curr) || []) {
        queue.push(nextId);
      }
    }
    for (const id of nodeMap.keys()) {
      if (!visited.has(id)) {
        warnings.push({
          code: 'UNREACHABLE_NODE',
          path: '/nodes',
          message: `Node "${id}" is not reachable from trigger "${triggerNode.id}".`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
