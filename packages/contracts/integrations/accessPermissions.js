/**
 * Granular Per-Integration Access Permissions Registry for FlowPilot AI.
 * Tailors selectable capabilities to each provider (e.g., Mail Read/Write/Delete vs DB Read/Write/Delete)
 * and enforces them uniformly across the API and Execution Worker.
 */

const perm = (id, label, description, level = 'write') => ({ id, label, description, level });

export const PROVIDER_ACCESS_OPTIONS = {
  google: [
    perm('mail:read', 'Mail: Read', 'List and read Gmail messages and run email triggers', 'read'),
    perm('mail:write', 'Mail: Send & Draft', 'Send emails and create Gmail drafts', 'write'),
    perm('mail:delete', 'Mail: Delete', 'Trash or permanently delete Gmail messages', 'delete'),
    perm('sheets:read', 'Sheets: Read', 'Read spreadsheet values', 'read'),
    perm('sheets:write', 'Sheets: Write', 'Append rows and update spreadsheet cells', 'write'),
    perm('calendar:read', 'Calendar: Read', 'List Google Calendar events', 'read'),
    perm('calendar:write', 'Calendar: Write', 'Create Google Calendar events', 'write'),
    perm('drive:read', 'Drive: Read', 'List and inspect Google Drive files', 'read'),
    perm('drive:write', 'Drive: Write', 'Upload files and create docs in Google Drive', 'write'),
  ],
  microsoft_outlook: [
    perm('mail:read', 'Mail: Read', 'List, search, and read Outlook emails & attachments', 'read'),
    perm('mail:write', 'Mail: Send & Draft', 'Send Outlook emails and create drafts', 'write'),
    perm('calendar:read', 'Calendar: Read', 'List Outlook calendar events', 'read'),
    perm('calendar:write', 'Calendar: Write', 'Create Outlook calendar events', 'write'),
  ],
  telegram: [
    perm('messages:read', 'Bot: Read Updates', 'Receive messages and fetch bot updates', 'read'),
    perm('messages:send', 'Bot: Send Text', 'Send text messages to Telegram chats/channels', 'write'),
    perm('media:send', 'Bot: Send Media', 'Send photos and documents to Telegram chats', 'write'),
  ],
  slack: [
    perm('messages:read', 'Channels: Read', 'List channels and receive Slack event triggers', 'read'),
    perm('messages:send', 'Messages: Post', 'Post messages to Slack channels', 'write'),
  ],
  discord: [
    perm('messages:send', 'Messages: Send', 'Send messages to Discord channels', 'write'),
  ],
  zoom: [
    perm('meetings:read', 'Meetings: Read', 'Read Zoom profile and list/inspect meetings', 'read'),
    perm('meetings:write', 'Meetings: Schedule', 'Create new scheduled Zoom meetings', 'write'),
  ],
  todoist: [
    perm('tasks:read', 'Tasks: Read', 'List projects and active tasks', 'read'),
    perm('tasks:write', 'Tasks: Create & Edit', 'Create, update, complete, and reopen tasks', 'write'),
    perm('tasks:delete', 'Tasks: Delete', 'Permanently delete Todoist tasks', 'delete'),
  ],
  asana: [
    perm('tasks:read', 'Workspaces & Tasks: Read', 'List workspaces, projects, and tasks', 'read'),
    perm('tasks:write', 'Tasks: Create & Update', 'Create, assign, and update tasks', 'write'),
  ],
  github: [
    perm('repos:read', 'Repos & Issues: Read', 'List repositories, issues, and pull requests', 'read'),
    perm('issues:write', 'Issues & PRs: Write', 'Create issues, update issues, and post comments', 'write'),
  ],
  gitlab: [
    perm('repos:read', 'Projects & MRs: Read', 'List projects, issues, MRs, and pipeline status', 'read'),
    perm('issues:write', 'Issues: Write', 'Create, update, and close GitLab issues', 'write'),
    perm('pipelines:trigger', 'Pipelines: Trigger', 'Trigger GitLab CI/CD pipelines', 'write'),
  ],
  bitbucket: [
    perm('repos:read', 'Repos & PRs: Read', 'List repositories, pull requests, and pipelines', 'read'),
    perm('issues:write', 'Issues: Write', 'Create repository issues', 'write'),
    perm('pipelines:trigger', 'Pipelines: Trigger', 'Trigger Bitbucket Pipelines', 'write'),
  ],
  azure_devops: [
    perm('repos:read', 'Projects & Builds: Read', 'List projects, repos, and build runs', 'read'),
    perm('issues:write', 'Boards: Write', 'Create and update Azure Boards work items', 'write'),
    perm('pipelines:trigger', 'Pipelines: Trigger', 'Run Azure Pipelines', 'write'),
  ],
  jenkins: [
    perm('deployments:read', 'Jobs & Logs: Read', 'Inspect Jenkins jobs, build status, and console logs', 'read'),
    perm('deployments:trigger', 'Builds: Trigger', 'Trigger Jenkins controller builds', 'write'),
  ],
  vercel: [
    perm('deployments:read', 'Deployments: Read', 'List Vercel projects and deployment readiness', 'read'),
    perm('deployments:trigger', 'Deployments: Trigger', 'Trigger Vercel redeployments', 'write'),
  ],
  netlify: [
    perm('deployments:read', 'Sites & Deploys: Read', 'List Netlify sites and deploy status', 'read'),
    perm('deployments:trigger', 'Builds: Trigger', 'Trigger Netlify site builds', 'write'),
  ],
  docker_hub: [
    perm('deployments:read', 'Images & Tags: Read', 'List Docker Hub repositories and image tags', 'read'),
  ],
  hubspot: [
    perm('crm:read', 'CRM: Read & Search', 'List and search contacts, companies, and deals', 'read'),
    perm('crm:write', 'CRM: Create & Update', 'Create or update contacts, companies, and deals', 'write'),
  ],
  zoho_crm: [
    perm('crm:read', 'Modules: Read & Search', 'List and search Leads, Contacts, Accounts, and Deals', 'read'),
    perm('crm:write', 'Records: Create & Update', 'Create and update Zoho CRM records', 'write'),
  ],
  freshsales: [
    perm('crm:read', 'CRM: Search', 'Search Freshsales contacts, leads, and deals', 'read'),
    perm('crm:write', 'CRM: Create & Update', 'Create and update Freshsales CRM records', 'write'),
  ],
  notion: [
    perm('files:read', 'Pages & DBs: Read', 'Search pages and query Notion databases', 'read'),
    perm('files:write', 'Pages: Create', 'Create new Notion pages', 'write'),
  ],
  microsoft_onedrive: [
    perm('files:read', 'Files: Read & Search', 'List, search, and download OneDrive files', 'read'),
    perm('files:write', 'Files: Upload & Folders', 'Upload files and create OneDrive folders', 'write'),
  ],
  dropbox: [
    perm('files:read', 'Files: Read & Search', 'List, search, and download Dropbox files', 'read'),
    perm('files:write', 'Files: Upload & Folders', 'Upload files and create Dropbox folders', 'write'),
    perm('files:share', 'Links: Share', 'Create public/shared Dropbox links', 'write'),
  ],
  box: [
    perm('files:read', 'Files: Read & Search', 'List, search, and download Box files', 'read'),
    perm('files:write', 'Files: Upload & Folders', 'Upload files and create Box folders', 'write'),
    perm('files:share', 'Links: Share', 'Generate Box shared links', 'write'),
  ],
  miro: [
    perm('files:read', 'Boards: Read', 'List Miro boards and inspect board items', 'read'),
    perm('files:write', 'Boards: Edit Items', 'Create and update sticky notes on Miro boards', 'write'),
  ],
  supabase: [
    perm('db:read', 'Tables: Read & Select', 'Inspect tables and query rows via PostgREST', 'read'),
    perm('db:write', 'Rows: Insert & Update', 'Insert or update rows in Supabase tables', 'write'),
  ],
  postgresql: [
    perm('db:read', 'SQL: Read Queries & Schemas', 'List tables and execute read-only SELECT queries', 'read'),
    perm('db:write', 'SQL: Insert & Update', 'Insert rows, update rows, and run DML writes', 'write'),
    perm('db:delete', 'SQL: Delete Rows', 'Delete matching rows from PostgreSQL tables', 'delete'),
  ],
  mysql: [
    perm('db:read', 'SQL: Read Queries & Tables', 'List tables and execute read-only SELECT queries', 'read'),
    perm('db:write', 'SQL: Insert & Update', 'Insert rows, update rows, and run DML writes', 'write'),
    perm('db:delete', 'SQL: Delete Rows', 'Delete matching rows from MySQL tables', 'delete'),
  ],
  firebase: [
    perm('db:read', 'Firestore: Query & Read', 'Query collections and read Firestore documents', 'read'),
    perm('db:write', 'Firestore: Create & Update', 'Create and update Firestore documents', 'write'),
    perm('db:delete', 'Firestore: Delete Documents', 'Delete Cloud Firestore documents', 'delete'),
  ],
  mongodb_atlas: [
    perm('db:read', 'MongoDB: Find & Aggregate', 'List collections, find docs, and run read aggregations', 'read'),
    perm('db:write', 'MongoDB: Insert & Update', 'Insert and update MongoDB documents', 'write'),
    perm('db:delete', 'MongoDB: Delete Documents', 'Delete documents matching a filter', 'delete'),
  ],
  redis: [
    perm('db:read', 'Redis: Read Keys & Metadata', 'Run GET, TTL, TYPE, HGET, LRANGE, LLEN', 'read'),
    perm('db:write', 'Redis: Write Keys & Collections', 'Run SET, HSET, LPUSH, RPUSH', 'write'),
    perm('db:delete', 'Redis: Delete Keys & Fields', 'Run DEL and HDEL', 'delete'),
  ],
  google_bigquery: [
    perm('db:read', 'BigQuery: Datasets & Queries', 'List datasets/tables and execute Standard SQL queries', 'read'),
  ],
  tally: [
    perm('forms:read', 'Forms: Read & Submissions', 'List Tally forms, submissions, and receive webhooks', 'read'),
  ],
  zoho_books: [
    perm('finance:read', 'Accounting: Read', 'Read organizations, contacts, invoices, and expenses', 'read'),
    perm('finance:write', 'Invoices: Create & Update', 'Create and update Zoho Books invoices', 'write'),
  ],
  google_gemini: [
    perm('ai:read', 'Models: Discover', 'List active Gemini models', 'read'),
    perm('ai:generate', 'Inference: Generate', 'Run text and structured JSON generation', 'write'),
  ],
  groq: [
    perm('ai:read', 'Models: Discover', 'List available Groq models', 'read'),
    perm('ai:generate', 'Inference: Generate', 'Run text and structured JSON inference', 'write'),
  ],
  webhooks: [
    perm('webhooks:receive', 'Webhooks: Receive', 'Accept signed HTTP webhook triggers', 'read'),
  ],
};

const NODE_CAPABILITY_OVERRIDES = {
  // Google Workspace
  'gmail.list_messages': 'mail:read',
  'gmail.read_message': 'mail:read',
  'gmail.send_email': 'mail:write',
  'gmail.create_draft': 'mail:write',
  'gmail.delete_messages': 'mail:delete',
  'sheets.read_values': 'sheets:read',
  'sheets.append_rows': 'sheets:write',
  'sheets.update_cells': 'sheets:write',
  'calendar.list_events': 'calendar:read',
  'calendar.create_event': 'calendar:write',
  'drive.list_files': 'drive:read',
  'drive.upload_file': 'drive:write',

  // Outlook
  'microsoft_outlook.list_emails': 'mail:read',
  'microsoft_outlook.get_email': 'mail:read',
  'microsoft_outlook.send_email': 'mail:write',
  'microsoft_outlook.create_draft': 'mail:write',
  'microsoft_outlook.list_calendar_events': 'calendar:read',
  'microsoft_outlook.create_calendar_event': 'calendar:write',

  // Communication & PM
  'telegram.get_updates': 'messages:read',
  'telegram.send_message': 'messages:send',
  'telegram.send_media': 'media:send',
  'slack.list_channels': 'messages:read',
  'slack.send_message': 'messages:send',
  'discord.send_message': 'messages:send',
  'zoom.get_current_user': 'meetings:read',
  'zoom.list_meetings': 'meetings:read',
  'zoom.get_meeting': 'meetings:read',
  'zoom.create_meeting': 'meetings:write',
  'todoist.list_projects': 'tasks:read',
  'todoist.list_tasks': 'tasks:read',
  'todoist.create_task': 'tasks:write',
  'todoist.update_task': 'tasks:write',
  'todoist.complete_task': 'tasks:write',
  'todoist.reopen_task': 'tasks:write',
  'todoist.delete_task': 'tasks:delete',
  'asana.list_workspaces': 'tasks:read',
  'asana.list_projects': 'tasks:read',
  'asana.list_tasks': 'tasks:read',
  'asana.create_task': 'tasks:write',
  'asana.update_task': 'tasks:write',

  // DevTools & CI
  'github.list_repositories': 'repos:read',
  'github.list_issues': 'repos:read',
  'github.list_pull_requests': 'repos:read',
  'github.create_issue': 'issues:write',
  'github.update_issue': 'issues:write',
  'github.create_comment': 'issues:write',
  'gitlab.list_projects': 'repos:read',
  'gitlab.list_issues': 'repos:read',
  'gitlab.list_merge_requests': 'repos:read',
  'gitlab.get_pipeline_status': 'repos:read',
  'gitlab.create_issue': 'issues:write',
  'gitlab.update_issue': 'issues:write',
  'gitlab.trigger_pipeline': 'pipelines:trigger',
  'bitbucket.list_repositories': 'repos:read',
  'bitbucket.list_pull_requests': 'repos:read',
  'bitbucket.list_pipelines': 'repos:read',
  'bitbucket.create_issue': 'issues:write',
  'bitbucket.trigger_pipeline': 'pipelines:trigger',
  'azure_devops.list_projects': 'repos:read',
  'azure_devops.list_repositories': 'repos:read',
  'azure_devops.list_builds': 'repos:read',
  'azure_devops.create_work_item': 'issues:write',
  'azure_devops.update_work_item': 'issues:write',
  'azure_devops.trigger_pipeline': 'pipelines:trigger',
  'jenkins.list_jobs': 'deployments:read',
  'jenkins.get_build_status': 'deployments:read',
  'jenkins.get_build_log': 'deployments:read',
  'jenkins.trigger_build': 'deployments:trigger',
  'vercel.list_projects': 'deployments:read',
  'vercel.list_deployments': 'deployments:read',
  'vercel.get_deployment': 'deployments:read',
  'vercel.trigger_deployment': 'deployments:trigger',
  'netlify.list_sites': 'deployments:read',
  'netlify.list_deploys': 'deployments:read',
  'netlify.trigger_deploy': 'deployments:trigger',
  'docker_hub.list_repositories': 'deployments:read',
  'docker_hub.list_tags': 'deployments:read',

  // CRM
  'hubspot.list_objects': 'crm:read',
  'hubspot.search_objects': 'crm:read',
  'hubspot.create_contact': 'crm:write',
  'hubspot.update_contact': 'crm:write',
  'hubspot.create_company': 'crm:write',
  'hubspot.create_deal': 'crm:write',
  'zoho_crm.list_records': 'crm:read',
  'zoho_crm.search_records': 'crm:read',
  'zoho_crm.create_record': 'crm:write',
  'zoho_crm.update_record': 'crm:write',
  'freshsales.search_records': 'crm:read',
  'freshsales.create_record': 'crm:write',
  'freshsales.update_record': 'crm:write',

  // Storage & Docs
  'notion.search_pages': 'files:read',
  'notion.query_database': 'files:read',
  'notion.create_page': 'files:write',
  'microsoft_onedrive.list_files': 'files:read',
  'microsoft_onedrive.search_files': 'files:read',
  'microsoft_onedrive.download_file': 'files:read',
  'microsoft_onedrive.upload_file': 'files:write',
  'microsoft_onedrive.create_folder': 'files:write',
  'dropbox.list_folder': 'files:read',
  'dropbox.search_files': 'files:read',
  'dropbox.download_file': 'files:read',
  'dropbox.upload_file': 'files:write',
  'dropbox.create_folder': 'files:write',
  'dropbox.create_shared_link': 'files:share',
  'box.list_folder': 'files:read',
  'box.search_files': 'files:read',
  'box.download_file': 'files:read',
  'box.upload_file': 'files:write',
  'box.create_folder': 'files:write',
  'box.create_shared_link': 'files:share',
  'miro.list_boards': 'files:read',
  'miro.list_items': 'files:read',
  'miro.create_sticky_note': 'files:write',
  'miro.update_item': 'files:write',

  // Databases
  'supabase.list_tables': 'db:read',
  'supabase.select_rows': 'db:read',
  'supabase.insert_rows': 'db:write',
  'supabase.update_rows': 'db:write',
  'postgresql.list_tables': 'db:read',
  'postgresql.execute_query': 'db:read', // Write SQL also checked via allowWrite + db:write
  'postgresql.insert_row': 'db:write',
  'postgresql.update_rows': 'db:write',
  'postgresql.delete_rows': 'db:delete',
  'mysql.list_tables': 'db:read',
  'mysql.execute_query': 'db:read',
  'mysql.insert_row': 'db:write',
  'mysql.update_rows': 'db:write',
  'mysql.delete_rows': 'db:delete',
  'firebase.query_collection': 'db:read',
  'firebase.get_document': 'db:read',
  'firebase.create_document': 'db:write',
  'firebase.update_document': 'db:write',
  'firebase.delete_document': 'db:delete',
  'mongodb_atlas.list_collections': 'db:read',
  'mongodb_atlas.find_documents': 'db:read',
  'mongodb_atlas.aggregate': 'db:read',
  'mongodb_atlas.insert_document': 'db:write',
  'mongodb_atlas.update_document': 'db:write',
  'mongodb_atlas.delete_document': 'db:delete',
  'redis.get_key': 'db:read',
  'redis.key_metadata': 'db:read',
  'redis.set_key': 'db:write',
  'redis.delete_key': 'db:delete',
  'redis.hash_operation': 'db:write',
  'redis.list_operation': 'db:write',
  'google_bigquery.list_datasets': 'db:read',
  'google_bigquery.list_tables': 'db:read',
  'google_bigquery.execute_query': 'db:read',

  // Forms, Finance & AI
  'tally.list_forms': 'forms:read',
  'tally.list_submissions': 'forms:read',
  'tally.get_submission': 'forms:read',
  'zoho_books.list_organizations': 'finance:read',
  'zoho_books.list_contacts': 'finance:read',
  'zoho_books.list_invoices': 'finance:read',
  'zoho_books.get_invoice': 'finance:read',
  'zoho_books.list_expenses': 'finance:read',
  'zoho_books.create_invoice': 'finance:write',
  'zoho_books.update_invoice': 'finance:write',
  'google_gemini.list_models': 'ai:read',
  'google_gemini.generate_text': 'ai:generate',
  'google_gemini.generate_structured': 'ai:generate',
  'groq.list_models': 'ai:read',
  'groq.generate_text': 'ai:generate',
  'groq.generate_structured': 'ai:generate',
};

export function getProviderAccessOptions(provider) {
  return PROVIDER_ACCESS_OPTIONS[provider] || [
    perm('read', 'Read Access', 'Allow reading data', 'read'),
    perm('write', 'Write Access', 'Allow creating/updating data', 'write'),
  ];
}

export function getNodeRequiredCapability(nodeType, config = {}) {
  if (!nodeType) return null;
  if ((nodeType === 'postgresql.execute_query' || nodeType === 'mysql.execute_query') && config?.allowWrite) {
    return 'db:write';
  }
  if (nodeType === 'redis.hash_operation' || nodeType === 'redis.list_operation') {
    const op = String(config?.operation || '').toLowerCase();
    if (['hget', 'hgetall', 'lrange', 'llen'].includes(op)) return 'db:read';
    if (op === 'hdel') return 'db:delete';
    return 'db:write';
  }
  return NODE_CAPABILITY_OVERRIDES[nodeType] || null;
}

export function parseAllowedPermissions(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function deriveAccessModeFromPermissions(provider, selectedIds) {
  if (!Array.isArray(selectedIds)) return 'read_write';
  if (selectedIds.length === 0) return 'disabled';
  const opts = getProviderAccessOptions(provider);
  const selectedSet = new Set(selectedIds);
  const hasMutation = opts.some((o) => selectedSet.has(o.id) && o.level !== 'read');
  return hasMutation ? 'read_write' : 'read_only';
}

export function computePermissionsForAccessMode(provider, accessMode) {
  const opts = getProviderAccessOptions(provider);
  if (accessMode === 'disabled') return [];
  if (accessMode === 'read_only') return opts.filter((o) => o.level === 'read').map((o) => o.id);
  return opts.map((o) => o.id);
}

/**
 * Checks whether a workflow node is permitted under the integration's granular multi-select
 * permissions (and coarse access_mode fallback when allowed_permissions_json is unset).
 */
export function isNodeAllowedByPermissions({ nodeType, nodeDef, config, accessMode, allowedPermissions }) {
  if (accessMode === 'disabled') {
    return { allowed: false, reason: 'Integration is disabled by workspace restrictions' };
  }

  const perms = parseAllowedPermissions(allowedPermissions);
  const requiredCap = getNodeRequiredCapability(nodeType, config);

  if (Array.isArray(perms)) {
    if (perms.length === 0) {
      return { allowed: false, reason: 'No permissions are enabled for this integration' };
    }
    if (requiredCap) {
      if (!perms.includes(requiredCap)) {
        return {
          allowed: false,
          reason: `Action "${nodeType}" requires the "${requiredCap}" permission which is disabled for this integration`,
        };
      }
      return { allowed: true };
    }
  }

  if (accessMode === 'read_only' && nodeDef && nodeDef.riskCategory !== 'read_only') {
    return {
      allowed: false,
      reason: `Integration is restricted to read-only mode; "${nodeType}" is blocked`,
    };
  }
  return { allowed: true };
}
