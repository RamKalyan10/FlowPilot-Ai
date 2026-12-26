/**
 * MongoDB collection validators and index setup for FlowPilot AI.
 * Idempotent: safe to run on startup or via migration command.
 */
export async function ensureMongoCollectionsAndIndexes(db) {
  const existing = new Set((await db.listCollections().toArray()).map((c) => c.name));

  const collections = [
    'workflow_definitions',
    'workflow_run_contexts',
    'node_execution_records',
    'execution_events',
    'workflow_memory',
    'agent_checkpoints',
    'credential_vault',
    'simulation_scenarios',
    'workflow_templates',
    'copilot_messages',
    'copilot_task_states',
    'copilot_context_snapshots',
    'copilot_action_payloads',
  ];

  for (const name of collections) {
    if (!existing.has(name)) {
      await db.createCollection(name);
    }
  }

  await db.collection('workflow_definitions').createIndexes([
    { key: { workflowId: 1, version: 1 }, unique: true, name: 'uq_wf_version' },
    { key: { workspaceId: 1, createdAt: -1 }, name: 'idx_wf_def_workspace' },
  ]);

  await db.collection('workflow_run_contexts').createIndexes([
    { key: { runId: 1 }, unique: true, name: 'uq_run_context' },
    { key: { workspaceId: 1, createdAt: -1 }, name: 'idx_run_ctx_workspace' },
  ]);

  await db.collection('node_execution_records').createIndexes([
    { key: { runId: 1, nodeId: 1, attempt: 1 }, name: 'idx_node_exec_run' },
    { key: { workspaceId: 1, startedAt: -1 }, name: 'idx_node_exec_workspace' },
  ]);

  await db.collection('execution_events').createIndexes([
    { key: { runId: 1, sequence: 1 }, unique: true, name: 'uq_exec_event_seq' },
    { key: { createdAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 30, name: 'ttl_exec_events_30d' },
  ]);

  await db.collection('workflow_memory').createIndexes([
    { key: { workspaceId: 1, workflowId: 1, memoryType: 1 }, name: 'idx_wf_memory_scope' },
    { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: 'ttl_wf_memory_optional' },
  ]);

  await db.collection('credential_vault').createIndexes([
    { key: { integrationId: 1 }, unique: true, name: 'uq_cred_integration' },
    { key: { workspaceId: 1, provider: 1 }, name: 'idx_cred_workspace_provider' },
  ]);

  await db.collection('simulation_scenarios').createIndexes([
    { key: { workspaceId: 1, workflowId: 1, workflowVersion: 1 }, name: 'idx_sim_scenarios' },
  ]);

  await db.collection('workflow_templates').createIndexes([
    { key: { category: 1, name: 1 }, name: 'idx_templates_category' },
  ]);

  await db.collection('copilot_messages').createIndexes([
    { key: { sessionId: 1, createdAt: 1 }, name: 'idx_copilot_msg_session' },
    { key: { workspaceId: 1, createdAt: -1 }, name: 'idx_copilot_msg_workspace' },
    { key: { userId: 1, createdAt: -1 }, name: 'idx_copilot_msg_user' },
    { key: { createdAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 90, name: 'ttl_copilot_messages_90d' },
  ]);

  await db.collection('copilot_task_states').createIndexes([
    { key: { sessionId: 1 }, unique: true, name: 'uq_copilot_task_session' },
    { key: { workspaceId: 1, userId: 1, updatedAt: -1 }, name: 'idx_copilot_task_scope' },
  ]);

  await db.collection('copilot_context_snapshots').createIndexes([
    { key: { sessionId: 1, createdAt: -1 }, name: 'idx_copilot_ctx_session' },
    { key: { createdAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 30, name: 'ttl_copilot_ctx_30d' },
  ]);

  await db.collection('copilot_action_payloads').createIndexes([
    { key: { proposalId: 1 }, unique: true, name: 'uq_copilot_payload_proposal' },
    { key: { sessionId: 1 }, name: 'idx_copilot_payload_session' },
  ]);
}
