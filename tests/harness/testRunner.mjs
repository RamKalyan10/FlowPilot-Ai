import crypto from 'node:crypto';
import {
  validateWorkflowDefinition,
  getNodeDefinition,
  NODE_DEFINITIONS,
} from '../../packages/contracts/index.js';
import { resolveLoopItems } from '../../services/worker/src/engine/workflowEngine.js';
import { interpolateTemplates, evaluateCondition, resolvePath } from '../../services/worker/src/engine/expression.js';
import {
  normalizeEmailRecipients,
  buildGmailRawMessage,
  fetchGitHubFileContent,
  enrichGmailListMessages,
  executeNodeAction,
} from '../../services/worker/src/nodes/executors.js';
import { PROVIDER_EXECUTORS } from '../../services/worker/src/nodes/providers/index.js';

export {
  validateWorkflowDefinition,
  getNodeDefinition,
  NODE_DEFINITIONS,
  interpolateTemplates,
  evaluateCondition,
  resolvePath,
  normalizeEmailRecipients,
  buildGmailRawMessage,
  fetchGitHubFileContent,
  enrichGmailListMessages,
  PROVIDER_EXECUTORS,
};

/**
 * Wraps globalThis.fetch for isolated sandbox HTTP verification and restores cleanly.
 */
export async function withSandboxFetch(handler, fn) {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    const reqRecord = {
      url: String(url),
      method: String(init.method || 'GET').toUpperCase(),
      headers: init.headers || {},
      body: init.body || null,
    };
    requests.push(reqRecord);
    return handler(reqRecord, requests);
  };
  try {
    const result = await fn(requests);
    return { result, requests };
  } finally {
    globalThis.fetch = original;
  }
}

export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

/**
 * Deterministic in-memory FlowPilot Engine runner executing real expression,
 * branching, loop, parallel, retry, timeout, approval, disable bypass, and executor logic.
 */
export async function runSandboxWorkflow(
  definition,
  {
    initialInput = {},
    integrationExecutor = null,
    approvalDecision = 'approved',
    onStep = null,
    shouldCancelAfterNodes = null,
    checkpoint = null,
  } = {}
) {
  const valStart = performance.now();
  const validation = validateWorkflowDefinition(definition);
  const validationMs = +(performance.now() - valStart).toFixed(2);
  if (!validation.valid) {
    return {
      ok: false,
      status: 'validation_failed',
      validation,
      validationMs,
      executionMs: 0,
      nodeRuns: [],
      context: { input: initialInput, variables: {}, nodes: {} },
      error: validation.errors.map((e) => e.message).join('; '),
    };
  }

  const execStart = performance.now();
  const nodeMap = new Map((definition.nodes || []).map((n) => [n.id, n]));
  const outEdges = new Map();
  for (const e of definition.edges || []) {
    if (!outEdges.has(e.source)) outEdges.set(e.source, []);
    outEdges.get(e.source).push(e);
  }

  const context = {
    input: initialInput,
    variables: { ...(definition.variables || {}), ...(checkpoint?.variables || {}) },
    nodes: { ...(checkpoint?.nodes || {}) },
    lastOutput: checkpoint?.lastOutput ?? null,
  };
  const nodeRuns = [];
  const visited = new Set(checkpoint?.visited || []);
  const executedOnce = new Set();
  const timeoutSec = Number(definition.settings?.executionTimeoutSeconds || 0);
  const deadline = timeoutSec > 0 ? Date.now() + timeoutSec * 1000 : null;
  let cancelled = false;
  let waitingState = null;

  function collectStopSet(startIds) {
    const s = new Set();
    const q = [...startIds];
    while (q.length > 0) {
      const id = q.shift();
      if (s.has(id)) continue;
      s.add(id);
      for (const e of outEdges.get(id) || []) q.push(e.target);
    }
    return s;
  }

  async function execSingleNode(node) {
    const interpolatedConfig = interpolateTemplates(node.config || {}, context);

    // Core triggers, logic, and data transforms run directly via actual FlowPilot worker executeNodeAction
    if (
      node.type.startsWith('trigger.') ||
      node.type.startsWith('logic.') ||
      node.type.startsWith('data.')
    ) {
      return executeNodeAction({ node, context, workspaceId: 'ws-sandbox', runId: 'run-sandbox' });
    }

    if (node.type === 'control.delay') {
      return { output: { delayedSeconds: interpolatedConfig.delaySeconds || 1 }, selectedPort: 'output' };
    }

    if (node.type === 'control.approval') {
      if (approvalDecision === 'pending') {
        waitingState = { status: 'waiting_approval', pausedNodeId: node.id };
        return { paused: true, output: { awaitingApproval: true }, selectedPort: null };
      }
      return {
        output: { approved: approvalDecision === 'approved', decision: approvalDecision },
        selectedPort: approvalDecision === 'approved' ? 'approved' : 'rejected',
      };
    }

    if (integrationExecutor) {
      return integrationExecutor(node, interpolatedConfig, context);
    }

    throw new Error(`No sandbox integration executor provided for "${node.type}"`);
  }

  async function runQueue(initialQueue, stopSet = null, allowRevisit = false) {
    const localQ = [...initialQueue];
    const localVisited = new Set();

    while (localQ.length > 0) {
      if (shouldCancelAfterNodes && nodeRuns.length >= shouldCancelAfterNodes) {
        cancelled = true;
        return 'cancelled';
      }
      if (deadline && Date.now() > deadline) {
        throw Object.assign(new Error(`Workflow exceeded timeout (${timeoutSec}s)`), { code: 'EXECUTION_TIMEOUT' });
      }

      const nodeId = localQ.shift();
      if (stopSet && stopSet.has(nodeId)) continue;
      if (allowRevisit ? localVisited.has(nodeId) : visited.has(nodeId)) continue;
      if (allowRevisit) localVisited.add(nodeId);
      else visited.add(nodeId);

      const node = nodeMap.get(nodeId);
      if (!node) continue;

      if (node.disabled) {
        nodeRuns.push({ nodeId, nodeType: node.type, status: 'skipped', attempt: 1, durationMs: 0, output: { skipped: true } });
        context.nodes[nodeId] = { output: { skipped: true, disabled: true } };
        for (const e of outEdges.get(nodeId) || []) {
          if (['output', 'true', 'done', 'joined'].includes(e.sourcePort || 'output')) {
            localQ.push(e.target);
          }
        }
        continue;
      }

      if (node.executeOnce && executedOnce.has(nodeId)) {
        for (const e of outEdges.get(nodeId) || []) localQ.push(e.target);
        continue;
      }
      if (node.executeOnce) executedOnce.add(nodeId);

      if (node.type === 'logic.loop') {
        const edgesForNode = outEdges.get(nodeId) || [];
        const itemTargets = edgesForNode.filter((e) => e.sourcePort === 'item').map((e) => e.target);
        const doneTargets = edgesForNode.filter((e) => e.sourcePort === 'done').map((e) => e.target);
        const stop = collectStopSet(doneTargets);
        const maxIter = Math.min(Math.max(Number(node.config?.maxIterations || 50), 1), 1500);
        const items = resolveLoopItems(context, node.config?.itemsPath).slice(0, maxIter);
        const results = [];
        const errors = [];
        const onItemError = node.config?.onItemError === 'continue' ? 'continue' : 'stop';

        for (let i = 0; i < items.length; i++) {
          context.loop = { index: i, item: items[i], total: items.length };
          context.item = items[i];
          context.nodes[nodeId] = { output: { item: items[i], index: i, total: items.length, results } };
          try {
            const subStatus = await runQueue(itemTargets, stop, true);
            if (subStatus === 'cancelled') return 'cancelled';
            results.push({ index: i, item: items[i], output: context.lastOutput });
          } catch (err) {
            if (onItemError === 'continue') errors.push({ index: i, item: items[i], error: err.message });
            else throw err;
          }
        }
        const loopOut = { count: items.length, items, results, errors };
        context.nodes[nodeId] = { output: loopOut };
        context.lastOutput = loopOut;
        nodeRuns.push({ nodeId, nodeType: node.type, status: 'completed', attempt: 1, durationMs: 1, output: loopOut });
        for (const t of doneTargets) localQ.push(t);
        continue;
      }

      if (node.type === 'logic.parallel') {
        const edgesForNode = outEdges.get(nodeId) || [];
        const b1 = edgesForNode.filter((e) => e.sourcePort === 'branch_1').map((e) => e.target);
        const b2 = edgesForNode.filter((e) => e.sourcePort === 'branch_2').map((e) => e.target);
        const joined = edgesForNode.filter((e) => e.sourcePort === 'joined').map((e) => e.target);
        const stop = collectStopSet(joined);
        await Promise.all([runQueue(b1, stop, true), runQueue(b2, stop, true)]);
        const out = {
          branch_1: b1.map((id) => context.nodes[id]?.output),
          branch_2: b2.map((id) => context.nodes[id]?.output),
        };
        context.nodes[nodeId] = { output: out };
        context.lastOutput = out;
        nodeRuns.push({ nodeId, nodeType: node.type, status: 'completed', attempt: 1, durationMs: 1, output: out });
        for (const t of joined) localQ.push(t);
        continue;
      }

      const maxAttempts = node.retry?.enabled ? Math.max(Number(node.retry.maxAttempts || 2), 1) : 1;
      const retryDelayMs = Math.max(Number(node.retry?.delayMs || 10), 1);
      const tStart = performance.now();
      let attemptsUsed = 0;
      let res = null;
      let lastErr = null;

      for (let a = 1; a <= maxAttempts; a++) {
        attemptsUsed = a;
        try {
          const p = execSingleNode(node);
          res =
            node.timeoutMs > 0
              ? await Promise.race([
                  p,
                  new Promise((_, rej) => setTimeout(() => rej(new Error(`Node "${nodeId}" timed out`)), node.timeoutMs)),
                ])
              : await p;
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (a < maxAttempts) await new Promise((r) => setTimeout(r, retryDelayMs * a));
        }
      }

      if (lastErr) {
        nodeRuns.push({
          nodeId,
          nodeType: node.type,
          status: 'failed',
          attempt: attemptsUsed,
          durationMs: +(performance.now() - tStart).toFixed(2),
          error: lastErr.message,
        });
        if (node.continueOnError) {
          context.nodes[nodeId] = { output: { error: lastErr.message, skippedOnError: true } };
          context.lastOutput = context.nodes[nodeId].output;
          for (const e of outEdges.get(nodeId) || []) localQ.push(e.target);
          continue;
        }
        throw lastErr;
      }

      if (res?.paused) {
        nodeRuns.push({ nodeId, nodeType: node.type, status: 'waiting_approval', attempt: attemptsUsed, output: res.output });
        return 'waiting_approval';
      }

      context.nodes[nodeId] = { output: res.output };
      context.lastOutput = res.output;
      nodeRuns.push({
        nodeId,
        nodeType: node.type,
        status: 'completed',
        attempt: attemptsUsed,
        durationMs: +(performance.now() - tStart).toFixed(2),
        selectedPort: res.selectedPort || 'output',
        output: res.output,
      });
      onStep?.(nodeId, res);

      for (const e of outEdges.get(nodeId) || []) {
        if (!res.selectedPort || (e.sourcePort || 'output') === res.selectedPort) {
          localQ.push(e.target);
        }
      }
    }
    return 'completed';
  }

  try {
    const startNodes = checkpoint?.resumeNodeId ? [checkpoint.resumeNodeId] : [definition.trigger.nodeId];
    const finalState = await runQueue(startNodes, null, false);
    return {
      ok: finalState === 'completed' || finalState === 'waiting_approval' || finalState === 'cancelled',
      status: waitingState ? waitingState.status : cancelled ? 'cancelled' : finalState,
      runId: `run-${crypto.randomUUID().slice(0, 8)}`,
      validation,
      validationMs,
      executionMs: +(performance.now() - execStart).toFixed(2),
      nodeRuns,
      context,
      checkpoint: { nodes: context.nodes, lastOutput: context.lastOutput, variables: context.variables, visited: [...visited] },
    };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      validation,
      validationMs,
      executionMs: +(performance.now() - execStart).toFixed(2),
      nodeRuns,
      context,
      error: err.message,
      errorCode: err.code || 'NODE_ERROR',
    };
  }
}

export function buildWorkflow({ name, triggerType = 'trigger.manual', triggerConfig = {}, nodes = [], edges = [], settings = {}, ...extra }) {
  const { id: _ignoredId, ...schemaExtras } = extra;
  return {
    schemaVersion: '1.0',
    name,
    trigger: { nodeId: 'trigger-1' },
    nodes: [
      { id: 'trigger-1', type: triggerType, version: 1, label: 'Trigger', config: triggerConfig },
      ...nodes.map((n) => ({ version: 1, ...n })),
    ],
    edges,
    settings: { executionTimeoutSeconds: 300, errorPolicy: 'stop', maxRetries: 1, approvalPolicy: 'workspace_default', ...settings },
    ...schemaExtras,
  };
}
