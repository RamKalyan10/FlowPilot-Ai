import crypto from 'node:crypto';
import {
  RUN_STATUSES,
  NODE_STATUSES,
  EXECUTION_EVENT_TYPES,
  validateWorkflowDefinition,
  getNodeDefinition,
} from '@flowpilot/contracts';
import { getTidbPool, getMongoDb, getRedis, logger } from '../config.js';
import { executeNodeAction } from '../nodes/executors.js';
import { resolvePath } from './expression.js';
import {
  workflowRunsTotal,
  workflowRunsActiveGauge,
  workflowDurationSeconds,
  workflowFailureCategoryTotal,
  workflowLongRunningTotal,
  nodeExecutionsTotal,
  nodeDurationSeconds,
  nodeFailuresTotal,
  categorizeNodeType,
  classifyErrorCategory,
} from '../observability/metrics.js';
import { withWorkerSpan } from '../observability/tracing.js';

async function emitExecutionEvent({ runId, workspaceId, eventType, nodeId = null, message, metadata = {} }) {
  const db = await getMongoDb();
  const last = await db
    .collection('execution_events')
    .find({ runId })
    .sort({ sequence: -1 })
    .limit(1)
    .toArray();
  const sequence = (last[0]?.sequence || 0) + 1;

  const evt = {
    runId,
    workspaceId,
    eventType,
    nodeId,
    sequence,
    message,
    metadata,
    createdAt: new Date(),
  };

  await db.collection('execution_events').insertOne(evt);
  await getRedis().publish(`run:events:${runId}`, JSON.stringify(evt)).catch(() => {});
}

async function shouldRequireApproval({ workspaceId, node, definition }) {
  if (node.type === 'control.approval') return true;
  const reg = getNodeDefinition(node.type);
  if (!reg) return true;

  const policyMode = definition.settings?.approvalPolicy || 'workspace_default';
  if (policyMode === 'always_require' && reg.category !== 'trigger') return true;
  if (policyMode === 'auto_read_only' && reg.riskCategory === 'read_only') return false;

  const pool = getTidbPool();
  const [wsRows] = await pool.query('SELECT settings_json FROM workspaces WHERE id = ? LIMIT 1', [workspaceId]);
  const wsPolicy = wsRows[0]?.settings_json?.approvalPolicy;
  if (wsPolicy && typeof wsPolicy[reg.riskCategory] === 'boolean') {
    return wsPolicy[reg.riskCategory];
  }
  return reg.riskCategory !== 'read_only';
}

export function resolveLoopItems(context, itemsPath) {
  const cleanPath = String(itemsPath || '').trim().replace(/^\{\{|\}\}$/g, '').trim();
  const raw = cleanPath ? resolvePath(context, cleanPath) : context.lastOutput;
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    for (const key of ['emails', 'items', 'messages', 'results', 'rows', 'lines']) {
      if (Array.isArray(raw[key])) return raw[key];
    }
  }
  if (typeof raw === 'string') {
    return raw.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

function collectSubgraphStopSet(startIds, outEdges) {
  const visited = new Set();
  const q = [...startIds];
  while (q.length > 0) {
    const id = q.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    for (const e of outEdges.get(id) || []) q.push(e.target);
  }
  return visited;
}

export async function processWorkflowRunJob({ runId, resumeFromNodeId = null, approvalDecision = null }, runQueue) {
  const pool = getTidbPool();
  const db = await getMongoDb();

  const [runs] = await pool.query('SELECT * FROM workflow_runs WHERE id = ? LIMIT 1', [runId]);
  if (runs.length === 0) return;
  const run = runs[0];

  if (run.status === RUN_STATUSES.CANCELLED || run.status === RUN_STATUSES.COMPLETED) {
    return;
  }

  const startTime = Date.now();
  workflowRunsActiveGauge.inc();
  try {
    await pool.query(
      `UPDATE workflow_runs SET status = 'validating', started_at = COALESCE(started_at, UTC_TIMESTAMP(3)), updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [runId]
    );

    const defDoc = await db.collection('workflow_definitions').findOne({
      workflowId: run.workflow_id,
      version: run.workflow_version,
    });

    if (!defDoc?.definition) {
      await failRun(pool, runId, run.workspace_id, 'MISSING_DEFINITION', 'Workflow definition not found in MongoDB', run.execution_mode, startTime);
      return;
    }

    const validation = validateWorkflowDefinition(defDoc.definition);
    if (!validation.valid) {
      await failRun(pool, runId, run.workspace_id, 'VALIDATION_ERROR', JSON.stringify(validation.errors), run.execution_mode, startTime);
      return;
    }

    const definition = defDoc.definition;
    const runCtxDoc = await db.collection('workflow_run_contexts').findOne({ runId });
    const context = {
      input: runCtxDoc?.input || {},
      variables: { ...(definition.variables || {}), ...(runCtxDoc?.executionVariables || {}) },
      nodes: runCtxDoc?.currentCheckpoint?.nodes || {},
      lastOutput: runCtxDoc?.currentCheckpoint?.lastOutput || null,
    };

    await pool.query(`UPDATE workflow_runs SET status = 'running', updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [runId]);
    await emitExecutionEvent({
      runId,
      workspaceId: run.workspace_id,
      eventType: resumeFromNodeId ? EXECUTION_EVENT_TYPES.RUN_RESUMED : EXECUTION_EVENT_TYPES.RUN_STARTED,
      message: resumeFromNodeId ? `Resumed from node ${resumeFromNodeId}` : 'Workflow run started',
    });

    const nodeMap = new Map(definition.nodes.map((n) => [n.id, n]));
    const outEdges = new Map();
    for (const e of definition.edges) {
      if (!outEdges.has(e.source)) outEdges.set(e.source, []);
      outEdges.get(e.source).push(e);
    }

    const queue = resumeFromNodeId ? [resumeFromNodeId] : [definition.trigger.nodeId];
    const visited = new Set();
    const executedOnceNodes = new Set();
    const wfTimeoutSec = Number(definition.settings?.executionTimeoutSeconds || 0);
    const workflowDeadlineMs = wfTimeoutSec > 0 ? startTime + wfTimeoutSec * 1000 : null;

    async function executeQueuedSubgraph(initialQueue, stopSet = null, allowRevisit = false) {
      const localQueue = [...initialQueue];
      const localVisited = new Set();
      while (localQueue.length > 0) {
        if (workflowDeadlineMs && Date.now() > workflowDeadlineMs) {
          await failRun(pool, runId, run.workspace_id, 'EXECUTION_TIMEOUT', `Workflow exceeded configured timeout (${wfTimeoutSec}s)`, run.execution_mode, startTime, {
            definition,
            failedNodeId: localQueue[0] || null,
            workflowId: run.workflow_id,
            runCtxDoc,
            db,
          });
          return 'failed';
        }
        const [[freshRun]] = await pool.query('SELECT status FROM workflow_runs WHERE id = ? LIMIT 1', [runId]);
        if (freshRun?.status === RUN_STATUSES.CANCELLED) {
          workflowRunsTotal.inc({ status: 'cancelled', mode: run.execution_mode || 'live' });
          workflowDurationSeconds.observe({ status: 'cancelled' }, (Date.now() - startTime) / 1000);
          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.RUN_CANCELLED,
            message: 'Run cancelled by user',
          });
          return 'cancelled';
        }

        const nodeId = localQueue.shift();
        if (stopSet && stopSet.has(nodeId)) continue;
        if (allowRevisit ? localVisited.has(nodeId) : visited.has(nodeId)) continue;
        if (allowRevisit) localVisited.add(nodeId);
        else visited.add(nodeId);

        const node = nodeMap.get(nodeId);
        if (!node) continue;

        if (node.executeOnce && executedOnceNodes.has(nodeId)) {
          for (const edge of outEdges.get(nodeId) || []) {
            if (edge.sourcePort === 'output' || edge.sourcePort === 'true' || edge.sourcePort === 'done' || edge.sourcePort === 'joined') {
              localQueue.push(edge.target);
            }
          }
          continue;
        }
        if (node.executeOnce) executedOnceNodes.add(nodeId);

        if (node.disabled) {
          const skipRunId = crypto.randomUUID();
          await pool.query(
            `INSERT INTO node_runs (id, run_id, node_id, node_type, attempt, status, started_at, ended_at, duration_ms, created_at, updated_at)
             VALUES (?, ?, ?, ?, 1, 'skipped', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
            [skipRunId, runId, nodeId, node.type]
          );
          context.nodes[nodeId] = { output: { skipped: true, disabled: true } };
          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.NODE_COMPLETED,
            nodeId,
            message: `Skipped disabled node ${node.label || node.type}`,
          });
          for (const edge of outEdges.get(nodeId) || []) {
            if (edge.sourcePort === 'output' || edge.sourcePort === 'true' || edge.sourcePort === 'done' || edge.sourcePort === 'joined') {
              localQueue.push(edge.target);
            }
          }
          continue;
        }

        if (resumeFromNodeId === nodeId && approvalDecision) {
          const port = node.type === 'control.approval' ? approvalDecision : 'output';
          if (approvalDecision === 'rejected' && node.type !== 'control.approval') {
            await failRun(pool, runId, run.workspace_id, 'APPROVAL_REJECTED', `Action "${nodeId}" was rejected by reviewer`, run.execution_mode, startTime);
            return 'failed';
          }
          if (approvalDecision === 'approved' && node.type === 'control.approval') {
            for (const e of outEdges.get(nodeId) || []) {
              if (e.sourcePort === port) localQueue.push(e.target);
            }
            resumeFromNodeId = null;
            continue;
          }
          resumeFromNodeId = null;
        } else if (node.type === 'logic.loop') {
          const loopStart = Date.now();
          const edgesForNode = outEdges.get(nodeId) || [];
          const itemTargets = edgesForNode.filter((e) => e.sourcePort === 'item').map((e) => e.target);
          const doneTargets = edgesForNode.filter((e) => e.sourcePort === 'done').map((e) => e.target);
          const doneReachable = collectSubgraphStopSet(doneTargets, outEdges);
          const maxIter = Math.min(Math.max(Number(node.config?.maxIterations || 50), 1), 200);
          const items = resolveLoopItems(context, node.config?.itemsPath).slice(0, maxIter);
          const results = [];
          const errors = [];
          const onItemError = node.config?.onItemError === 'continue' ? 'continue' : 'stop';

          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.NODE_STARTED,
            nodeId,
            message: `Looping over ${items.length} item(s)`,
          });

          for (let idx = 0; idx < items.length; idx++) {
            const item = items[idx];
            context.loop = { index: idx, item, total: items.length };
            context.item = item;
            context.nodes[nodeId] = { output: { item, index: idx, total: items.length, results } };
            try {
              const status = await executeQueuedSubgraph(itemTargets, doneReachable, true);
              if (status === 'cancelled' || status === 'failed') return status;
              results.push({ index: idx, item, output: context.lastOutput });
            } catch (loopErr) {
              if (onItemError === 'continue') {
                errors.push({ index: idx, item, error: loopErr.message });
              } else {
                throw loopErr;
              }
            }
          }
          const loopOut = { count: items.length, items, results, errors };
          context.nodes[nodeId] = { output: loopOut };
          context.lastOutput = loopOut;
          nodeExecutionsTotal.inc({ node_category: 'loop', node_type: node.type, provider: 'core', status: 'completed' });
          nodeDurationSeconds.observe({ node_category: 'loop', node_type: node.type, provider: 'core', status: 'completed' }, (Date.now() - loopStart) / 1000);
          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.NODE_COMPLETED,
            nodeId,
            message: `Completed loop (${items.length} iterations, ${errors.length} errors)`,
          });
          for (const t of doneTargets) localQueue.push(t);
          continue;
        } else if (node.type === 'logic.parallel') {
          const parStart = Date.now();
          const edgesForNode = outEdges.get(nodeId) || [];
          const b1Targets = edgesForNode.filter((e) => e.sourcePort === 'branch_1').map((e) => e.target);
          const b2Targets = edgesForNode.filter((e) => e.sourcePort === 'branch_2').map((e) => e.target);
          const joinedTargets = edgesForNode.filter((e) => e.sourcePort === 'joined').map((e) => e.target);
          const joinedReachable = collectSubgraphStopSet(joinedTargets, outEdges);

          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.NODE_STARTED,
            nodeId,
            message: 'Executing parallel branches',
          });
          const [s1, s2] = await Promise.all([
            executeQueuedSubgraph(b1Targets, joinedReachable, true),
            executeQueuedSubgraph(b2Targets, joinedReachable, true),
          ]);
          if (s1 === 'cancelled' || s1 === 'failed') return s1;
          if (s2 === 'cancelled' || s2 === 'failed') return s2;

          const parOut = { branch_1: b1Targets.map((id) => context.nodes[id]?.output), branch_2: b2Targets.map((id) => context.nodes[id]?.output) };
          context.nodes[nodeId] = { output: parOut };
          context.lastOutput = parOut;
          nodeExecutionsTotal.inc({ node_category: 'parallel', node_type: node.type, provider: 'core', status: 'completed' });
          nodeDurationSeconds.observe({ node_category: 'parallel', node_type: node.type, provider: 'core', status: 'completed' }, (Date.now() - parStart) / 1000);
          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.NODE_COMPLETED,
            nodeId,
            message: 'Completed parallel branches',
          });
          for (const t of joinedTargets) localQueue.push(t);
          continue;
        } else if (node.type === 'control.delay') {
          const delayMs = (node.config?.delaySeconds || 10) * 1000;
          nodeExecutionsTotal.inc({ node_category: 'delay', node_type: node.type, provider: 'core', status: 'completed' });
          await pool.query(`UPDATE workflow_runs SET status = 'waiting', updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [runId]);
          workflowRunsTotal.inc({ status: 'waiting', mode: run.execution_mode || 'live' });
          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.RUN_WAITING,
            nodeId,
            message: `Delaying execution for ${node.config?.delaySeconds || 10}s`,
          });
          const nextTargets = (outEdges.get(nodeId) || []).map((e) => e.target);
          if (nextTargets.length > 0 && runQueue) {
            await runQueue.add(
              'workflow-run',
              { runId, resumeFromNodeId: nextTargets[0] },
              { delay: delayMs, jobId: `${runId}_delay_${nodeId}` }
            );
          }
          return 'waiting';
        } else if (await shouldRequireApproval({ workspaceId: run.workspace_id, node, definition })) {
          if (run.execution_mode === 'live' || run.execution_mode === 'test') {
            const approvalId = crypto.randomUUID();
            const reg = getNodeDefinition(node.type);
            await pool.query(
              `INSERT INTO approvals (id, workspace_id, workflow_id, run_id, node_id, status, risk_category, expires_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, 'pending', ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
              [approvalId, run.workspace_id, run.workflow_id, runId, nodeId, reg?.riskCategory || 'write']
            );
            await pool.query(`UPDATE workflow_runs SET status = 'waiting_approval', updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [runId]);
            nodeExecutionsTotal.inc({ node_category: 'approval', node_type: node.type, provider: 'core', status: 'waiting' });
            workflowRunsTotal.inc({ status: 'waiting_approval', mode: run.execution_mode || 'live' });
            await db.collection('workflow_run_contexts').updateOne(
              { runId },
              { $set: { currentCheckpoint: { nodes: context.nodes, lastOutput: context.lastOutput }, updatedAt: new Date() } }
            );
            await emitExecutionEvent({
              runId,
              workspaceId: run.workspace_id,
              eventType: EXECUTION_EVENT_TYPES.RUN_WAITING_APPROVAL,
              nodeId,
              message: `Waiting for human approval (${approvalId})`,
              metadata: { approvalId },
            });
            return 'waiting_approval';
          }
        }

        const nodeRunId = crypto.randomUUID();
        const nodeStart = Date.now();
        const nodeDef = getNodeDefinition(node.type);
        const nodeCategory = categorizeNodeType(node.type);
        const providerLabel = nodeDef?.provider || (node.type.includes('.') ? node.type.split('.')[0] : 'core');
        await pool.query(
          `INSERT INTO node_runs (id, run_id, node_id, node_type, attempt, status, started_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
          [nodeRunId, runId, nodeId, node.type, NODE_STATUSES.RUNNING]
        );
        await emitExecutionEvent({
          runId,
          workspaceId: run.workspace_id,
          eventType: EXECUTION_EVENT_TYPES.NODE_STARTED,
          nodeId,
          message: `Executing ${node.type}`,
        });

        let attemptsUsed = 1;
        try {
          let result;
          if (node.type === 'control.sub_workflow') {
            const subWfId = node.config?.workflowId;
            const depth = Number(runCtxDoc?.input?._depth || 0);
            if (!subWfId) throw new Error('control.sub_workflow requires config.workflowId');
            if (depth >= 4) throw new Error('Sub-workflow maximum recursion depth (4) exceeded');
            const [subRows] = await pool.query(
              'SELECT id, current_version, published_version FROM workflows WHERE id = ? AND workspace_id = ? LIMIT 1',
              [subWfId, run.workspace_id]
            );
            if (subRows.length === 0) throw new Error(`Target sub-workflow "${subWfId}" not found in workspace`);
            const subWf = subRows[0];
            const subVer = Number(node.config?.version || subWf.published_version || subWf.current_version);
            const subDefDoc = await db.collection('workflow_definitions').findOne({ workflowId: subWfId, version: subVer });
            if (!subDefDoc?.definition) throw new Error(`Sub-workflow "${subWfId}" v${subVer} definition missing`);
            const subRunId = crypto.randomUUID();
            const subInput = { ...(node.config?.input || {}), _depth: depth + 1, _parentRunId: runId };
            await db.collection('workflow_run_contexts').insertOne({
              runId: subRunId,
              workflowId: subWfId,
              workspaceId: run.workspace_id,
              workflowVersion: subVer,
              executionMode: run.execution_mode || 'live',
              input: subInput,
              executionVariables: {},
              currentCheckpoint: {},
              status: 'queued',
              createdAt: new Date(),
              updatedAt: new Date(),
            });
            await pool.query(
              `INSERT INTO workflow_runs (id, workflow_id, workspace_id, workflow_version, trigger_type, execution_mode, status, idempotency_key, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'trigger.manual', ?, 'queued', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
              [subRunId, subWfId, run.workspace_id, subVer, run.execution_mode || 'live', `sub_${runId}_${nodeId}_${crypto.randomUUID().slice(0, 8)}`]
            );
            await processWorkflowRunJob({ runId: subRunId }, runQueue);
            const [[subDone]] = await pool.query('SELECT status, error_summary FROM workflow_runs WHERE id = ?', [subRunId]);
            if (subDone?.status === 'failed') {
              throw new Error(subDone.error_summary || `Sub-workflow ${subWfId} failed`);
            }
            const subCtxAfter = await db.collection('workflow_run_contexts').findOne({ runId: subRunId });
            result = {
              output: { subRunId, status: subDone?.status || 'completed', output: subCtxAfter?.currentCheckpoint?.lastOutput ?? null },
              selectedPort: 'output',
            };
          } else {
            const maxAttempts = node.retry?.enabled ? Math.min(Math.max(Number(node.retry.maxAttempts || 2), 1), 5) : 1;
            const retryDelayMs = Math.min(Math.max(Number(node.retry?.delayMs || definition.settings?.retryDelayMs || 1000), 100), 30000);
            const nodeTimeoutMs = Number(node.timeoutMs || 0);
            let lastErr = null;
            for (let attempt = 1; attempt <= maxAttempts; attempt++) {
              attemptsUsed = attempt;
              try {
                const execPromise = withWorkerSpan(
                  'workflow.node.execute',
                  { 'flowpilot.node_type': node.type, 'flowpilot.provider': providerLabel, 'flowpilot.attempt': attempt },
                  () => executeNodeAction({ node, context, workspaceId: run.workspace_id, runId })
                );
                result = nodeTimeoutMs > 0
                  ? await Promise.race([
                      execPromise,
                      new Promise((_, rej) => setTimeout(() => rej(new Error(`Node "${nodeId}" timed out after ${nodeTimeoutMs}ms`)), nodeTimeoutMs)),
                    ])
                  : await execPromise;
                lastErr = null;
                break;
              } catch (attemptErr) {
                lastErr = attemptErr;
                if (attempt < maxAttempts) {
                  await new Promise((r) => setTimeout(r, retryDelayMs * attempt));
                }
              }
            }
            if (lastErr) throw lastErr;
          }
          const durationMs = Date.now() - nodeStart;
          nodeExecutionsTotal.inc({ node_category: nodeCategory, node_type: node.type, provider: providerLabel, status: 'completed' });
          nodeDurationSeconds.observe({ node_category: nodeCategory, node_type: node.type, provider: providerLabel, status: 'completed' }, durationMs / 1000);

          context.nodes[nodeId] = { output: result.output };
          context.lastOutput = result.output;

          const recRes = await db.collection('node_execution_records').insertOne({
            runId,
            workflowId: run.workflow_id,
            workspaceId: run.workspace_id,
            nodeId,
            nodeType: node.type,
            attempt: attemptsUsed,
            input: node.config || {},
            output: result.output,
            error: null,
            startedAt: new Date(nodeStart),
            finishedAt: new Date(),
            durationMs,
          });

          await pool.query(
            `UPDATE node_runs SET status = ?, attempt = ?, ended_at = UTC_TIMESTAMP(3), duration_ms = ?, output_document_id = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
            [NODE_STATUSES.COMPLETED, attemptsUsed, durationMs, recRes.insertedId.toString(), nodeRunId]
          );

          await db.collection('workflow_run_contexts').updateOne(
            { runId },
            {
              $set: {
                executionVariables: context.variables,
                currentCheckpoint: { nodes: context.nodes, lastOutput: context.lastOutput },
                updatedAt: new Date(),
              },
            }
          );

          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.NODE_COMPLETED,
            nodeId,
            message: `Completed ${node.type} in ${durationMs}ms`,
          });

          for (const edge of outEdges.get(nodeId) || []) {
            if (!result.selectedPort || edge.sourcePort === result.selectedPort) {
              localQueue.push(edge.target);
            }
          }
        } catch (err) {
          const durationMs = Date.now() - nodeStart;
          const errCategory = classifyErrorCategory(err);
          nodeExecutionsTotal.inc({ node_category: nodeCategory, node_type: node.type, provider: providerLabel, status: 'failed' });
          nodeDurationSeconds.observe({ node_category: nodeCategory, node_type: node.type, provider: providerLabel, status: 'failed' }, durationMs / 1000);
          nodeFailuresTotal.inc({ node_category: nodeCategory, node_type: node.type, error_category: errCategory });
          logger.error({ err: err.message, errorType: err.code || 'NODE_ERROR', errorCategory: errCategory, runId, nodeId }, 'Node execution failed');
          await pool.query(
            `UPDATE node_runs SET status = ?, attempt = ?, ended_at = UTC_TIMESTAMP(3), duration_ms = ?, error_code = ?, error_summary = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
            [NODE_STATUSES.FAILED, attemptsUsed, durationMs, err.code || 'NODE_ERROR', err.message, nodeRunId]
          );
          await emitExecutionEvent({
            runId,
            workspaceId: run.workspace_id,
            eventType: EXECUTION_EVENT_TYPES.NODE_FAILED,
            nodeId,
            message: err.message,
          });
          if (node.continueOnError) {
            context.nodes[nodeId] = { output: { error: err.message, skippedOnError: true } };
            context.lastOutput = context.nodes[nodeId].output;
            for (const edge of outEdges.get(nodeId) || []) {
              if (edge.sourcePort === 'output' || edge.sourcePort === 'false' || edge.sourcePort === 'done') {
                localQueue.push(edge.target);
              }
            }
            continue;
          }
          if (allowRevisit) throw err;
          await failRun(pool, runId, run.workspace_id, err.code || 'NODE_ERROR', `Node "${nodeId}" failed: ${err.message}`, run.execution_mode, startTime, {
            definition,
            failedNodeId: nodeId,
            workflowId: run.workflow_id,
            runCtxDoc,
            db,
          });
          return 'failed';
        }
      }
      return 'completed';
    }

    const subgraphStatus = await executeQueuedSubgraph(queue, null, false);
    if (subgraphStatus !== 'completed') return;

    const totalDuration = Date.now() - startTime;
    const longThresholdMs = Number(process.env.LONG_WORKFLOW_THRESHOLD_MS || 30000);
    if (totalDuration >= longThresholdMs) {
      workflowLongRunningTotal.inc();
    }
    workflowRunsTotal.inc({ status: 'completed', mode: run.execution_mode || 'live' });
    workflowDurationSeconds.observe({ status: 'completed' }, totalDuration / 1000);
    await pool.query(
      `UPDATE workflow_runs SET status = 'completed', ended_at = UTC_TIMESTAMP(3), duration_ms = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [totalDuration, runId]
    );
    await pool.query(`UPDATE workflows SET last_run_at = UTC_TIMESTAMP(3) WHERE id = ?`, [run.workflow_id]);
    await emitExecutionEvent({
      runId,
      workspaceId: run.workspace_id,
      eventType: EXECUTION_EVENT_TYPES.RUN_COMPLETED,
      message: `Workflow completed in ${totalDuration}ms`,
    });
  } finally {
    workflowRunsActiveGauge.dec();
  }
}

async function failRun(pool, runId, workspaceId, errorCode, errorSummary, mode = 'live', startTime = Date.now(), errorContext = null) {
  workflowRunsTotal.inc({ status: 'failed', mode: mode || 'live' });
  workflowFailureCategoryTotal.inc({ error_code: errorCode || 'NODE_ERROR' });
  workflowDurationSeconds.observe({ status: 'failed' }, (Date.now() - startTime) / 1000);
  await pool.query(
    `UPDATE workflow_runs SET status = 'failed', ended_at = UTC_TIMESTAMP(3), error_code = ?, error_summary = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
    [errorCode, errorSummary, runId]
  );
  await emitExecutionEvent({
    runId,
    workspaceId,
    eventType: EXECUTION_EVENT_TYPES.RUN_FAILED,
    message: errorSummary,
    metadata: { errorCode },
  });

  const errorWfId = errorContext?.definition?.settings?.errorWorkflowId;
  if (
    errorWfId &&
    errorWfId !== errorContext.workflowId &&
    !errorContext.runCtxDoc?.input?._isErrorWorkflow &&
    errorContext.db
  ) {
    try {
      const [errRows] = await pool.query(
        'SELECT id, current_version, published_version FROM workflows WHERE id = ? AND workspace_id = ? LIMIT 1',
        [errorWfId, workspaceId]
      );
      if (errRows.length > 0) {
        const ew = errRows[0];
        const ewVer = ew.published_version || ew.current_version;
        const ewRunId = crypto.randomUUID();
        await errorContext.db.collection('workflow_run_contexts').insertOne({
          runId: ewRunId,
          workflowId: errorWfId,
          workspaceId,
          workflowVersion: ewVer,
          executionMode: mode || 'live',
          input: {
            _isErrorWorkflow: true,
            failedWorkflowId: errorContext.workflowId,
            failedRunId: runId,
            failedNodeId: errorContext.failedNodeId || null,
            errorCode,
            errorMessage: errorSummary,
            timestamp: new Date().toISOString(),
          },
          executionVariables: {},
          currentCheckpoint: {},
          status: 'queued',
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        await pool.query(
          `INSERT INTO workflow_runs (id, workflow_id, workspace_id, workflow_version, trigger_type, execution_mode, status, idempotency_key, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'trigger.manual', ?, 'queued', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
          [ewRunId, errorWfId, workspaceId, ewVer, mode || 'live', `errwf:${runId}:${errorWfId}`]
        );
        await pool.query(
          `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json, status, attempts, available_at, created_at)
           VALUES (?, 'run.dispatched', 'workflow_run', ?, ?, 'pending', 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
          [crypto.randomUUID(), ewRunId, JSON.stringify({ runId: ewRunId, workflowId: errorWfId, workspaceId })]
        );
      }
    } catch (ewErr) {
      logger.warn({ err: ewErr.message, errorWfId, runId }, 'Failed to trigger error workflow');
    }
  }
}
