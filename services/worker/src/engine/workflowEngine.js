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

    while (queue.length > 0) {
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
        return;
      }

      const nodeId = queue.shift();
      if (visited.has(nodeId)) continue;
      visited.add(nodeId);

      const node = nodeMap.get(nodeId);
      if (!node) continue;

      if (resumeFromNodeId === nodeId && approvalDecision) {
        const port = node.type === 'control.approval' ? approvalDecision : 'output';
        if (approvalDecision === 'rejected' && node.type !== 'control.approval') {
          await failRun(pool, runId, run.workspace_id, 'APPROVAL_REJECTED', `Action "${nodeId}" was rejected by reviewer`, run.execution_mode, startTime);
          return;
        }
        if (approvalDecision === 'approved' && node.type === 'control.approval') {
          for (const e of outEdges.get(nodeId) || []) {
            if (e.sourcePort === port) queue.push(e.target);
          }
          resumeFromNodeId = null;
          continue;
        }
        resumeFromNodeId = null;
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
        return;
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
          return;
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

      try {
        const result = await withWorkerSpan(
          'workflow.node.execute',
          { 'flowpilot.node_type': node.type, 'flowpilot.provider': providerLabel },
          () => executeNodeAction({ node, context, workspaceId: run.workspace_id, runId })
        );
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
          attempt: 1,
          input: node.config || {},
          output: result.output,
          error: null,
          startedAt: new Date(nodeStart),
          finishedAt: new Date(),
          durationMs,
        });

        await pool.query(
          `UPDATE node_runs SET status = ?, ended_at = UTC_TIMESTAMP(3), duration_ms = ?, output_document_id = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
          [NODE_STATUSES.COMPLETED, durationMs, recRes.insertedId.toString(), nodeRunId]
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
            queue.push(edge.target);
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
          `UPDATE node_runs SET status = ?, ended_at = UTC_TIMESTAMP(3), duration_ms = ?, error_code = ?, error_summary = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
          [NODE_STATUSES.FAILED, durationMs, err.code || 'NODE_ERROR', err.message, nodeRunId]
        );
        await emitExecutionEvent({
          runId,
          workspaceId: run.workspace_id,
          eventType: EXECUTION_EVENT_TYPES.NODE_FAILED,
          nodeId,
          message: err.message,
        });
        await failRun(pool, runId, run.workspace_id, err.code || 'NODE_ERROR', `Node "${nodeId}" failed: ${err.message}`, run.execution_mode, startTime);
        return;
      }
    }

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

async function failRun(pool, runId, workspaceId, errorCode, errorSummary, mode = 'live', startTime = Date.now()) {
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
}
