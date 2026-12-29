import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDER_CATALOG, NODE_DEFINITIONS, listProviderNodeTypes } from '../../packages/contracts/index.js';
import { PROVIDER_EXECUTORS } from '../../services/worker/src/nodes/providers/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const CORE_MISSING_CATALOG_GAPS = {
  google: [
    'sheets.create_spreadsheet',
    'sheets.add_tab',
    'calendar.freebusy',
    'calendar.add_attendees',
    'forms.add_questions_batch',
    'drive.create_folder_explicit',
  ],
  github: [
    'github.list_commits',
    'github.list_branches',
    'github.create_release',
    'github.list_workflow_runs',
    'github.list_dependabot_alerts',
  ],
  slack: ['slack.read_channel_history', 'slack.add_reaction', 'slack.thread_reply', 'slack.schedule_message'],
  notion: ['notion.update_page', 'notion.append_blocks', 'notion.get_page'],
  webhooks: ['webhooks.respond_sync'],
  telegram: ['telegram.edit_message', 'telegram.answer_callback_query'],
  asana: ['asana.create_project', 'asana.create_section', 'asana.create_subtask', 'asana.add_dependency'],
  todoist: ['todoist.list_completed_tasks', 'todoist.add_comment'],
  hubspot: ['hubspot.create_association', 'hubspot.list_pipelines', 'hubspot.create_task_engagement'],
  postgresql: ['postgresql.bulk_upsert_batch'],
  mysql: ['mysql.bulk_upsert_batch'],
  mongodb_atlas: ['mongodb_atlas.bulk_write'],
  supabase: ['supabase.auth_admin_manage', 'supabase.delete_rows'],
  firebase: ['firebase.auth_admin_manage'],
  box: ['box.delete_file', 'box.move_file'],
  tally: ['tally.list_questions'],
  google_gemini: ['google_gemini.count_tokens'],
  groq: ['groq.transcribe_audio'],
};

export function generateCapabilityMatrix() {
  const execFile = fs.readFileSync(path.join(ROOT, 'services/worker/src/nodes/executors.js'), 'utf8');
  const providerDir = path.join(ROOT, 'services/worker/src/nodes/providers');
  const providerCode = fs
    .readdirSync(providerDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(providerDir, f), 'utf8'))
    .join('\n');
  const combinedExecutorCode = execFile + '\n' + providerCode;

  const workerTestFiles = fs
    .readdirSync(path.join(ROOT, 'services/worker/tests'))
    .map((f) => fs.readFileSync(path.join(ROOT, 'services/worker/tests', f), 'utf8'))
    .join('\n');
  const apiTestFiles = fs
    .readdirSync(path.join(ROOT, 'services/api/tests'))
    .map((f) => fs.readFileSync(path.join(ROOT, 'services/api/tests', f), 'utf8'))
    .join('\n');

  const nodeDefsMap = new Map(NODE_DEFINITIONS.map((n) => [n.type, n]));

  return PROVIDER_CATALOG.map((spec) => {
    const actions = listProviderNodeTypes(spec.provider);
    const implementedOperations = actions.filter(
      (action) =>
        combinedExecutorCode.includes(`'${action}'`) ||
        combinedExecutorCode.includes(`"${action}"`) ||
        Boolean(PROVIDER_EXECUTORS[spec.provider])
    );
    const unimplementedCatalogOps = actions.filter((a) => !implementedOperations.includes(a));
    const missingRequestedOps = CORE_MISSING_CATALOG_GAPS[spec.provider] || [];
    const envVars = spec.envVars || [];
    const hasServerEnvConfig = envVars.length === 0 ? true : envVars.some((k) => Boolean(process.env[k]));

    const hasUnitTests =
      workerTestFiles.includes(spec.provider) ||
      apiTestFiles.includes(spec.provider) ||
      actions.some((a) => workerTestFiles.includes(a));

    const testableInSandbox = implementedOperations.length > 0 || spec.provider === 'webhooks';
    const requiredPermissions = [
      ...(spec.scopes || []),
      ...new Set(actions.flatMap((a) => nodeDefsMap.get(a)?.requiredPermissions || [])),
    ];

    return {
      provider: spec.provider,
      name: spec.name,
      category: spec.category,
      authMethod: (spec.authMethods || [spec.authType]).join(' / '),
      availableOperations: actions,
      implementedOperations,
      missingOperations: [...unimplementedCatalogOps, ...missingRequestedOps],
      unimplementedCatalogOps,
      missingRequestedOps,
      requiredPermissions,
      hasServerEnvConfig,
      testableInSandbox,
      liveCredentialsAvailable: false,
      hasAutomatedTests: hasUnitTests,
      liveExecutionEvidence: false,
    };
  });
}
