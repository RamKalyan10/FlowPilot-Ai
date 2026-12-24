export const RUN_STATUSES = Object.freeze({
  QUEUED: 'queued',
  VALIDATING: 'validating',
  RUNNING: 'running',
  WAITING_APPROVAL: 'waiting_approval',
  WAITING: 'waiting',
  RETRYING: 'retrying',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
});

export const TERMINAL_RUN_STATUSES = new Set([
  RUN_STATUSES.COMPLETED,
  RUN_STATUSES.FAILED,
  RUN_STATUSES.CANCELLED,
  RUN_STATUSES.EXPIRED,
]);

export const EXECUTION_MODES = Object.freeze({
  SIMULATION: 'simulation',
  TEST: 'test',
  LIVE: 'live',
});

export const WORKFLOW_STATUSES = Object.freeze({
  DRAFT: 'draft',
  VALIDATED: 'validated',
  ACTIVE: 'active',
  PAUSED: 'paused',
  ARCHIVED: 'archived',
});

export const NODE_STATUSES = Object.freeze({
  NOT_STARTED: 'not_started',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  WAITING: 'waiting',
  WAITING_APPROVAL: 'waiting_approval',
  SKIPPED: 'skipped',
});

export const EXECUTION_EVENT_TYPES = Object.freeze({
  RUN_QUEUED: 'run.queued',
  RUN_VALIDATING: 'run.validating',
  RUN_STARTED: 'run.started',
  RUN_COMPLETED: 'run.completed',
  RUN_FAILED: 'run.failed',
  RUN_CANCELLED: 'run.cancelled',
  RUN_WAITING_APPROVAL: 'run.waiting_approval',
  RUN_WAITING: 'run.waiting',
  RUN_RESUMED: 'run.resumed',
  NODE_STARTED: 'node.started',
  NODE_COMPLETED: 'node.completed',
  NODE_FAILED: 'node.failed',
  NODE_SKIPPED: 'node.skipped',
  NODE_RETRYING: 'node.retrying',
});

export const WORKSPACE_ROLES = Object.freeze({
  OWNER: 'owner',
  ADMIN: 'admin',
  EDITOR: 'editor',
  VIEWER: 'viewer',
});

export const ROLE_HIERARCHY = Object.freeze({
  viewer: 1,
  editor: 2,
  admin: 3,
  owner: 4,
});
