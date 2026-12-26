/**
 * Workflow Node Definitions for the 30 New FlowPilot Integrations.
 * Merged into packages/contracts/workflow/nodeRegistry.js as the single source of truth.
 */

const DEFAULT_IN = [{ name: 'input', label: 'Input' }];
const DEFAULT_OUT = [{ name: 'output', label: 'Output' }];

function makeProviderNode(def) {
  const properties = {
    integrationId: {
      type: 'string',
      title: 'Connection',
      description: 'Optional workspace integration connection ID (defaults to active workspace connection).',
    },
    ...(def.configSchema?.properties || {}),
  };
  return {
    version: 1,
    category: 'integration',
    inputPorts: DEFAULT_IN,
    outputPorts: DEFAULT_OUT,
    requiredPermissions: [],
    riskCategory: 'read_only',
    supportsRetry: true,
    supportsIdempotency: true,
    defaultTimeoutMs: 30000,
    maxTimeoutMs: 120000,
    ...def,
    configSchema: {
      type: 'object',
      required: def.configSchema?.required || [],
      properties,
    },
  };
}

export const PROVIDER_NODE_DEFINITIONS = [
  // =========================================================================
  // 1. TELEGRAM
  // =========================================================================
  makeProviderNode({
    type: 'telegram.send_message',
    displayName: 'Telegram: Send Message',
    description: 'Send a text message to a Telegram chat or channel via Bot API.',
    provider: 'telegram',
    riskCategory: 'external_communication',
    supportsIdempotency: false,
    configSchema: {
      required: ['chatId', 'text'],
      properties: {
        chatId: { type: 'string', title: 'Chat ID or @channelusername' },
        text: { type: 'string', title: 'Message Text' },
        parseMode: { type: 'string', title: 'Parse Mode', enum: ['HTML', 'MarkdownV2', 'Markdown', 'Plain'], default: 'HTML' },
        disableNotification: { type: 'boolean', title: 'Silent Notification', default: false },
      },
    },
    outputSchema: { type: 'object', properties: { messageId: { type: 'integer' }, chatId: { type: 'string' }, date: { type: 'integer' } } },
  }),
  makeProviderNode({
    type: 'telegram.send_media',
    displayName: 'Telegram: Send Media',
    description: 'Send a photo or document URL to a Telegram chat.',
    provider: 'telegram',
    riskCategory: 'external_communication',
    supportsIdempotency: false,
    configSchema: {
      required: ['chatId', 'mediaUrl'],
      properties: {
        chatId: { type: 'string', title: 'Chat ID or @channelusername' },
        mediaType: { type: 'string', title: 'Media Type', enum: ['photo', 'document'], default: 'photo' },
        mediaUrl: { type: 'string', title: 'Media URL or File ID' },
        caption: { type: 'string', title: 'Caption' },
      },
    },
  }),
  makeProviderNode({
    type: 'telegram.get_updates',
    displayName: 'Telegram: Get Bot Updates',
    description: 'Fetch recent updates/messages received by your Telegram bot.',
    provider: 'telegram',
    configSchema: {
      properties: {
        offset: { type: 'integer', title: 'Offset' },
        limit: { type: 'integer', title: 'Limit', default: 20, minimum: 1, maximum: 100 },
      },
    },
  }),

  // =========================================================================
  // 2. MICROSOFT OUTLOOK
  // =========================================================================
  makeProviderNode({
    type: 'microsoft_outlook.list_emails',
    displayName: 'Outlook: List Emails',
    description: 'List or search messages in Microsoft Outlook via Graph API.',
    provider: 'microsoft_outlook',
    configSchema: {
      properties: {
        search: { type: 'string', title: 'Search Query' },
        top: { type: 'integer', title: 'Max Results', default: 10, minimum: 1, maximum: 50 },
      },
    },
  }),
  makeProviderNode({
    type: 'microsoft_outlook.get_email',
    displayName: 'Outlook: Get Email',
    description: 'Retrieve a specific Outlook email and optional attachments metadata.',
    provider: 'microsoft_outlook',
    configSchema: {
      required: ['messageId'],
      properties: {
        messageId: { type: 'string', title: 'Message ID' },
        includeAttachments: { type: 'boolean', title: 'Include Attachments', default: false },
      },
    },
  }),
  makeProviderNode({
    type: 'microsoft_outlook.send_email',
    displayName: 'Outlook: Send Email',
    description: 'Send an email via connected Microsoft Outlook account.',
    provider: 'microsoft_outlook',
    riskCategory: 'external_communication',
    supportsIdempotency: false,
    configSchema: {
      required: ['to', 'subject', 'body'],
      properties: {
        to: { type: 'string', title: 'Recipient Email (comma-separated for multiple)' },
        cc: { type: 'string', title: 'CC' },
        subject: { type: 'string', title: 'Subject' },
        body: { type: 'string', title: 'Body Content' },
        contentType: { type: 'string', title: 'Format', enum: ['Text', 'HTML'], default: 'Text' },
      },
    },
  }),
  makeProviderNode({
    type: 'microsoft_outlook.create_draft',
    displayName: 'Outlook: Create Draft',
    description: 'Create an Outlook email draft without sending.',
    provider: 'microsoft_outlook',
    riskCategory: 'write',
    configSchema: {
      required: ['to', 'subject', 'body'],
      properties: {
        to: { type: 'string', title: 'Recipient Email' },
        subject: { type: 'string', title: 'Subject' },
        body: { type: 'string', title: 'Draft Body' },
      },
    },
  }),
  makeProviderNode({
    type: 'microsoft_outlook.list_calendar_events',
    displayName: 'Outlook: List Calendar Events',
    description: 'Retrieve upcoming events from your Microsoft Outlook calendar.',
    provider: 'microsoft_outlook',
    configSchema: {
      properties: {
        top: { type: 'integer', title: 'Max Events', default: 10, minimum: 1, maximum: 50 },
      },
    },
  }),
  makeProviderNode({
    type: 'microsoft_outlook.create_calendar_event',
    displayName: 'Outlook: Create Calendar Event',
    description: 'Create an event on Microsoft Outlook Calendar.',
    provider: 'microsoft_outlook',
    riskCategory: 'write',
    configSchema: {
      required: ['subject', 'startDateTime', 'endDateTime'],
      properties: {
        subject: { type: 'string', title: 'Event Subject' },
        startDateTime: { type: 'string', title: 'Start ISO Datetime' },
        endDateTime: { type: 'string', title: 'End ISO Datetime' },
        timeZone: { type: 'string', title: 'Time Zone', default: 'UTC' },
        body: { type: 'string', title: 'Description' },
      },
    },
  }),

  // =========================================================================
  // 3. ZOOM (FREE/BASIC ENTITLEMENT SAFE)
  // =========================================================================
  makeProviderNode({
    type: 'zoom.get_current_user',
    displayName: 'Zoom: Get Account Profile',
    description: 'Retrieve authenticated Zoom user profile and account license type.',
    provider: 'zoom',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'zoom.list_meetings',
    displayName: 'Zoom: List Meetings',
    description: 'List Zoom meetings within your connected account entitlements.',
    provider: 'zoom',
    configSchema: {
      properties: {
        type: { type: 'string', title: 'Meeting Type', enum: ['scheduled', 'live', 'upcoming'], default: 'upcoming' },
        pageSize: { type: 'integer', title: 'Page Size', default: 20, minimum: 1, maximum: 100 },
      },
    },
  }),
  makeProviderNode({
    type: 'zoom.get_meeting',
    displayName: 'Zoom: Get Meeting Details',
    description: 'Retrieve metadata and join URL for a specific Zoom meeting ID.',
    provider: 'zoom',
    configSchema: {
      required: ['meetingId'],
      properties: {
        meetingId: { type: 'string', title: 'Meeting ID' },
      },
    },
  }),
  makeProviderNode({
    type: 'zoom.create_meeting',
    displayName: 'Zoom: Create Scheduled Meeting',
    description: 'Create a standard scheduled Zoom meeting (40-min cap on Free Basic accounts).',
    provider: 'zoom',
    riskCategory: 'write',
    supportsIdempotency: false,
    configSchema: {
      required: ['topic'],
      properties: {
        topic: { type: 'string', title: 'Meeting Topic' },
        startTime: { type: 'string', title: 'Start Time (ISO 8601)' },
        duration: { type: 'integer', title: 'Duration (minutes)', default: 30, minimum: 1, maximum: 240 },
        timezone: { type: 'string', title: 'Timezone', default: 'UTC' },
        agenda: { type: 'string', title: 'Agenda' },
      },
    },
  }),

  // =========================================================================
  // 4. TODOIST
  // =========================================================================
  makeProviderNode({
    type: 'todoist.list_projects',
    displayName: 'Todoist: List Projects',
    description: 'List Todoist projects for the connected user.',
    provider: 'todoist',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'todoist.list_tasks',
    displayName: 'Todoist: List Tasks',
    description: 'Retrieve active Todoist tasks optionally filtered by project.',
    provider: 'todoist',
    configSchema: {
      properties: {
        projectId: { type: 'string', title: 'Project ID' },
        filter: { type: 'string', title: 'Todoist Filter Query' },
      },
    },
  }),
  makeProviderNode({
    type: 'todoist.create_task',
    displayName: 'Todoist: Create Task',
    description: 'Create a new task in Todoist.',
    provider: 'todoist',
    riskCategory: 'write',
    configSchema: {
      required: ['content'],
      properties: {
        content: { type: 'string', title: 'Task Title' },
        description: { type: 'string', title: 'Description' },
        projectId: { type: 'string', title: 'Project ID' },
        dueString: { type: 'string', title: 'Due String (e.g. tomorrow 9am)' },
        priority: { type: 'integer', title: 'Priority (1-4)', default: 1, minimum: 1, maximum: 4 },
      },
    },
  }),
  makeProviderNode({
    type: 'todoist.update_task',
    displayName: 'Todoist: Update Task',
    description: 'Update content, due date, or priority of an existing Todoist task.',
    provider: 'todoist',
    riskCategory: 'write',
    configSchema: {
      required: ['taskId'],
      properties: {
        taskId: { type: 'string', title: 'Task ID' },
        content: { type: 'string', title: 'New Title' },
        description: { type: 'string', title: 'Description' },
        dueString: { type: 'string', title: 'Due String' },
        priority: { type: 'integer', title: 'Priority (1-4)', minimum: 1, maximum: 4 },
      },
    },
  }),
  makeProviderNode({
    type: 'todoist.complete_task',
    displayName: 'Todoist: Complete Task',
    description: 'Mark a Todoist task as completed.',
    provider: 'todoist',
    riskCategory: 'write',
    configSchema: { required: ['taskId'], properties: { taskId: { type: 'string', title: 'Task ID' } } },
  }),
  makeProviderNode({
    type: 'todoist.reopen_task',
    displayName: 'Todoist: Reopen Task',
    description: 'Reopen a previously completed Todoist task.',
    provider: 'todoist',
    riskCategory: 'write',
    configSchema: { required: ['taskId'], properties: { taskId: { type: 'string', title: 'Task ID' } } },
  }),
  makeProviderNode({
    type: 'todoist.delete_task',
    displayName: 'Todoist: Delete Task',
    description: 'Delete a Todoist task permanently.',
    provider: 'todoist',
    riskCategory: 'write',
    configSchema: { required: ['taskId'], properties: { taskId: { type: 'string', title: 'Task ID' } } },
  }),

  // =========================================================================
  // 5. ASANA
  // =========================================================================
  makeProviderNode({
    type: 'asana.list_workspaces',
    displayName: 'Asana: List Workspaces',
    description: 'List accessible Asana workspaces.',
    provider: 'asana',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'asana.list_projects',
    displayName: 'Asana: List Projects',
    description: 'List projects in an Asana workspace.',
    provider: 'asana',
    configSchema: {
      required: ['workspaceGid'],
      properties: { workspaceGid: { type: 'string', title: 'Workspace GID' } },
    },
  }),
  makeProviderNode({
    type: 'asana.list_tasks',
    displayName: 'Asana: List Tasks',
    description: 'Retrieve tasks inside an Asana project.',
    provider: 'asana',
    configSchema: {
      required: ['projectGid'],
      properties: { projectGid: { type: 'string', title: 'Project GID' } },
    },
  }),
  makeProviderNode({
    type: 'asana.create_task',
    displayName: 'Asana: Create Task',
    description: 'Create and optionally assign a new task in Asana.',
    provider: 'asana',
    riskCategory: 'write',
    configSchema: {
      required: ['name'],
      properties: {
        workspaceGid: { type: 'string', title: 'Workspace GID' },
        projectGid: { type: 'string', title: 'Project GID' },
        name: { type: 'string', title: 'Task Name' },
        notes: { type: 'string', title: 'Notes' },
        assignee: { type: 'string', title: 'Assignee User GID or me' },
        dueOn: { type: 'string', title: 'Due Date (YYYY-MM-DD)' },
      },
    },
  }),
  makeProviderNode({
    type: 'asana.update_task',
    displayName: 'Asana: Update Task',
    description: 'Update fields, assignee, or completion state of an Asana task.',
    provider: 'asana',
    riskCategory: 'write',
    configSchema: {
      required: ['taskGid'],
      properties: {
        taskGid: { type: 'string', title: 'Task GID' },
        name: { type: 'string', title: 'Task Name' },
        notes: { type: 'string', title: 'Notes' },
        assignee: { type: 'string', title: 'Assignee User GID' },
        completed: { type: 'boolean', title: 'Completed' },
        dueOn: { type: 'string', title: 'Due Date (YYYY-MM-DD)' },
      },
    },
  }),

  // =========================================================================
  // 6. GITLAB
  // =========================================================================
  makeProviderNode({
    type: 'gitlab.list_projects',
    displayName: 'GitLab: List Projects',
    description: 'List GitLab projects accessible to the connected account.',
    provider: 'gitlab',
    configSchema: {
      properties: {
        search: { type: 'string', title: 'Search Filter' },
        membership: { type: 'boolean', title: 'Member Projects Only', default: true },
      },
    },
  }),
  makeProviderNode({
    type: 'gitlab.list_issues',
    displayName: 'GitLab: List Issues',
    description: 'List issues for a GitLab project.',
    provider: 'gitlab',
    configSchema: {
      required: ['projectId'],
      properties: {
        projectId: { type: 'string', title: 'Project ID or URL-encoded path' },
        state: { type: 'string', title: 'State', enum: ['opened', 'closed', 'all'], default: 'opened' },
      },
    },
  }),
  makeProviderNode({
    type: 'gitlab.create_issue',
    displayName: 'GitLab: Create Issue',
    description: 'Create an issue inside a GitLab project.',
    provider: 'gitlab',
    riskCategory: 'write',
    configSchema: {
      required: ['projectId', 'title'],
      properties: {
        projectId: { type: 'string', title: 'Project ID' },
        title: { type: 'string', title: 'Issue Title' },
        description: { type: 'string', title: 'Description' },
        labels: { type: 'string', title: 'Comma-separated Labels' },
      },
    },
  }),
  makeProviderNode({
    type: 'gitlab.update_issue',
    displayName: 'GitLab: Update / Close Issue',
    description: 'Update or close a GitLab project issue.',
    provider: 'gitlab',
    riskCategory: 'write',
    configSchema: {
      required: ['projectId', 'issueIid'],
      properties: {
        projectId: { type: 'string', title: 'Project ID' },
        issueIid: { type: 'integer', title: 'Issue IID' },
        title: { type: 'string', title: 'Title' },
        description: { type: 'string', title: 'Description' },
        stateEvent: { type: 'string', title: 'State Transition', enum: ['close', 'reopen'] },
      },
    },
  }),
  makeProviderNode({
    type: 'gitlab.list_merge_requests',
    displayName: 'GitLab: List Merge Requests',
    description: 'Retrieve merge requests for a GitLab project.',
    provider: 'gitlab',
    configSchema: {
      required: ['projectId'],
      properties: {
        projectId: { type: 'string', title: 'Project ID' },
        state: { type: 'string', title: 'State', enum: ['opened', 'merged', 'closed', 'all'], default: 'opened' },
      },
    },
  }),
  makeProviderNode({
    type: 'gitlab.get_pipeline_status',
    displayName: 'GitLab: Get Pipeline Status',
    description: 'Retrieve recent pipelines or a specific pipeline status in GitLab.',
    provider: 'gitlab',
    configSchema: {
      required: ['projectId'],
      properties: {
        projectId: { type: 'string', title: 'Project ID' },
        pipelineId: { type: 'integer', title: 'Pipeline ID (optional)' },
      },
    },
  }),
  makeProviderNode({
    type: 'gitlab.trigger_pipeline',
    displayName: 'GitLab: Trigger Pipeline',
    description: 'Start a CI/CD pipeline on a branch or tag in GitLab.',
    provider: 'gitlab',
    riskCategory: 'write',
    configSchema: {
      required: ['projectId', 'ref'],
      properties: {
        projectId: { type: 'string', title: 'Project ID' },
        ref: { type: 'string', title: 'Branch or Tag Name', default: 'main' },
      },
    },
  }),

  // =========================================================================
  // 7. BITBUCKET
  // =========================================================================
  makeProviderNode({
    type: 'bitbucket.list_repositories',
    displayName: 'Bitbucket: List Repositories',
    description: 'List Bitbucket Cloud repositories in a workspace.',
    provider: 'bitbucket',
    configSchema: {
      required: ['workspace'],
      properties: { workspace: { type: 'string', title: 'Bitbucket Workspace Slug' } },
    },
  }),
  makeProviderNode({
    type: 'bitbucket.list_pull_requests',
    displayName: 'Bitbucket: List Pull Requests',
    description: 'Retrieve pull requests for a Bitbucket repository.',
    provider: 'bitbucket',
    configSchema: {
      required: ['workspace', 'repoSlug'],
      properties: {
        workspace: { type: 'string', title: 'Workspace Slug' },
        repoSlug: { type: 'string', title: 'Repository Slug' },
        state: { type: 'string', title: 'State', enum: ['OPEN', 'MERGED', 'DECLINED', 'SUPERSEDED'], default: 'OPEN' },
      },
    },
  }),
  makeProviderNode({
    type: 'bitbucket.create_issue',
    displayName: 'Bitbucket: Create Issue',
    description: 'Create an issue on a Bitbucket repository (issue tracker must be enabled).',
    provider: 'bitbucket',
    riskCategory: 'write',
    configSchema: {
      required: ['workspace', 'repoSlug', 'title'],
      properties: {
        workspace: { type: 'string', title: 'Workspace Slug' },
        repoSlug: { type: 'string', title: 'Repository Slug' },
        title: { type: 'string', title: 'Issue Title' },
        content: { type: 'string', title: 'Description' },
      },
    },
  }),
  makeProviderNode({
    type: 'bitbucket.list_pipelines',
    displayName: 'Bitbucket: List Pipelines',
    description: 'Retrieve Bitbucket Pipelines run status.',
    provider: 'bitbucket',
    configSchema: {
      required: ['workspace', 'repoSlug'],
      properties: {
        workspace: { type: 'string', title: 'Workspace Slug' },
        repoSlug: { type: 'string', title: 'Repository Slug' },
      },
    },
  }),
  makeProviderNode({
    type: 'bitbucket.trigger_pipeline',
    displayName: 'Bitbucket: Trigger Pipeline',
    description: 'Trigger a Bitbucket Pipeline on a branch.',
    provider: 'bitbucket',
    riskCategory: 'write',
    configSchema: {
      required: ['workspace', 'repoSlug', 'branch'],
      properties: {
        workspace: { type: 'string', title: 'Workspace Slug' },
        repoSlug: { type: 'string', title: 'Repository Slug' },
        branch: { type: 'string', title: 'Branch Name', default: 'main' },
      },
    },
  }),

  // =========================================================================
  // 8. AZURE DEVOPS
  // =========================================================================
  makeProviderNode({
    type: 'azure_devops.list_projects',
    displayName: 'Azure DevOps: List Projects',
    description: 'List projects in your Azure DevOps organization.',
    provider: 'azure_devops',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'azure_devops.create_work_item',
    displayName: 'Azure DevOps: Create Work Item',
    description: 'Create an Issue, Task, or Bug in Azure Boards.',
    provider: 'azure_devops',
    riskCategory: 'write',
    configSchema: {
      required: ['project', 'title'],
      properties: {
        project: { type: 'string', title: 'Project Name' },
        workItemType: { type: 'string', title: 'Work Item Type', enum: ['Task', 'Bug', 'Issue', 'User Story'], default: 'Task' },
        title: { type: 'string', title: 'Title' },
        description: { type: 'string', title: 'Description' },
      },
    },
  }),
  makeProviderNode({
    type: 'azure_devops.update_work_item',
    displayName: 'Azure DevOps: Update Work Item',
    description: 'Update title, state, or description of an Azure DevOps work item.',
    provider: 'azure_devops',
    riskCategory: 'write',
    configSchema: {
      required: ['project', 'workItemId'],
      properties: {
        project: { type: 'string', title: 'Project Name' },
        workItemId: { type: 'integer', title: 'Work Item ID' },
        title: { type: 'string', title: 'Title' },
        state: { type: 'string', title: 'State (e.g. Doing, Done)' },
      },
    },
  }),
  makeProviderNode({
    type: 'azure_devops.list_repositories',
    displayName: 'Azure DevOps: List Repositories',
    description: 'List Azure Repos Git repositories in a project.',
    provider: 'azure_devops',
    configSchema: {
      required: ['project'],
      properties: { project: { type: 'string', title: 'Project Name' } },
    },
  }),
  makeProviderNode({
    type: 'azure_devops.list_builds',
    displayName: 'Azure DevOps: List Builds',
    description: 'List recent Azure Pipelines builds in a project.',
    provider: 'azure_devops',
    configSchema: {
      required: ['project'],
      properties: {
        project: { type: 'string', title: 'Project Name' },
        top: { type: 'integer', title: 'Max Builds', default: 10 },
      },
    },
  }),
  makeProviderNode({
    type: 'azure_devops.trigger_pipeline',
    displayName: 'Azure DevOps: Trigger Pipeline',
    description: 'Run an Azure DevOps pipeline by pipeline ID.',
    provider: 'azure_devops',
    riskCategory: 'write',
    configSchema: {
      required: ['project', 'pipelineId'],
      properties: {
        project: { type: 'string', title: 'Project Name' },
        pipelineId: { type: 'integer', title: 'Pipeline ID' },
        branch: { type: 'string', title: 'Git Ref (e.g. refs/heads/main)', default: 'refs/heads/main' },
      },
    },
  }),

  // =========================================================================
  // 9. JENKINS
  // =========================================================================
  makeProviderNode({
    type: 'jenkins.list_jobs',
    displayName: 'Jenkins: List Jobs',
    description: 'List jobs configured on the connected Jenkins controller.',
    provider: 'jenkins',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'jenkins.get_build_status',
    displayName: 'Jenkins: Get Build Status',
    description: 'Retrieve build status and result for a Jenkins job.',
    provider: 'jenkins',
    configSchema: {
      required: ['jobName'],
      properties: {
        jobName: { type: 'string', title: 'Job Name' },
        buildNumber: { type: 'string', title: 'Build Number (or lastBuild)', default: 'lastBuild' },
      },
    },
  }),
  makeProviderNode({
    type: 'jenkins.get_build_log',
    displayName: 'Jenkins: Get Build Console Log',
    description: 'Retrieve progressive/full console output for a Jenkins build.',
    provider: 'jenkins',
    configSchema: {
      required: ['jobName'],
      properties: {
        jobName: { type: 'string', title: 'Job Name' },
        buildNumber: { type: 'string', title: 'Build Number (or lastBuild)', default: 'lastBuild' },
      },
    },
  }),
  makeProviderNode({
    type: 'jenkins.trigger_build',
    displayName: 'Jenkins: Trigger Build',
    description: 'Trigger a build (or parameterized build) on Jenkins.',
    provider: 'jenkins',
    riskCategory: 'write',
    configSchema: {
      required: ['jobName'],
      properties: {
        jobName: { type: 'string', title: 'Job Name' },
        parameters: { type: 'object', title: 'Build Parameters JSON' },
      },
    },
  }),

  // =========================================================================
  // 10. VERCEL
  // =========================================================================
  makeProviderNode({
    type: 'vercel.list_projects',
    displayName: 'Vercel: List Projects',
    description: 'List Vercel projects accessible to the connected token.',
    provider: 'vercel',
    configSchema: {
      properties: { limit: { type: 'integer', title: 'Max Projects', default: 20 } },
    },
  }),
  makeProviderNode({
    type: 'vercel.list_deployments',
    displayName: 'Vercel: List Deployments',
    description: 'List recent deployments in Vercel.',
    provider: 'vercel',
    configSchema: {
      properties: {
        projectId: { type: 'string', title: 'Project ID (optional)' },
        limit: { type: 'integer', title: 'Max Deployments', default: 10 },
      },
    },
  }),
  makeProviderNode({
    type: 'vercel.get_deployment',
    displayName: 'Vercel: Get Deployment Status',
    description: 'Get build state and URL for a Vercel deployment ID.',
    provider: 'vercel',
    configSchema: {
      required: ['deploymentId'],
      properties: { deploymentId: { type: 'string', title: 'Deployment ID' } },
    },
  }),
  makeProviderNode({
    type: 'vercel.trigger_deployment',
    displayName: 'Vercel: Trigger Redeploy',
    description: 'Redeploy an existing Vercel deployment (subject to Hobby non-commercial limits).',
    provider: 'vercel',
    riskCategory: 'write',
    configSchema: {
      required: ['name', 'deploymentId'],
      properties: {
        name: { type: 'string', title: 'Project Name' },
        deploymentId: { type: 'string', title: 'Source Deployment ID' },
        target: { type: 'string', title: 'Target Environment', enum: ['production', 'preview'], default: 'production' },
      },
    },
  }),

  // =========================================================================
  // 11. NETLIFY
  // =========================================================================
  makeProviderNode({
    type: 'netlify.list_sites',
    displayName: 'Netlify: List Sites',
    description: 'List Netlify sites in your account.',
    provider: 'netlify',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'netlify.list_deploys',
    displayName: 'Netlify: List Deploys',
    description: 'Retrieve deployment history for a Netlify site.',
    provider: 'netlify',
    configSchema: {
      required: ['siteId'],
      properties: { siteId: { type: 'string', title: 'Site ID' } },
    },
  }),
  makeProviderNode({
    type: 'netlify.trigger_deploy',
    displayName: 'Netlify: Trigger Site Build',
    description: 'Start a new production build on Netlify for the given Site ID.',
    provider: 'netlify',
    riskCategory: 'write',
    configSchema: {
      required: ['siteId'],
      properties: {
        siteId: { type: 'string', title: 'Site ID' },
        clearCache: { type: 'boolean', title: 'Clear Build Cache', default: false },
      },
    },
  }),

  // =========================================================================
  // 12. DOCKER HUB
  // =========================================================================
  makeProviderNode({
    type: 'docker_hub.list_repositories',
    displayName: 'Docker Hub: List Repositories',
    description: 'List Docker Hub repositories inside a namespace.',
    provider: 'docker_hub',
    configSchema: {
      required: ['namespace'],
      properties: {
        namespace: { type: 'string', title: 'Namespace / Username' },
        pageSize: { type: 'integer', title: 'Page Size', default: 25 },
      },
    },
  }),
  makeProviderNode({
    type: 'docker_hub.list_tags',
    displayName: 'Docker Hub: List Image Tags',
    description: 'List container image tags and digests for a Docker Hub repository.',
    provider: 'docker_hub',
    configSchema: {
      required: ['namespace', 'repository'],
      properties: {
        namespace: { type: 'string', title: 'Namespace / Username' },
        repository: { type: 'string', title: 'Repository Name' },
        pageSize: { type: 'integer', title: 'Page Size', default: 25 },
      },
    },
  }),

  // =========================================================================
  // 13. HUBSPOT
  // =========================================================================
  makeProviderNode({
    type: 'hubspot.list_objects',
    displayName: 'HubSpot: List CRM Records',
    description: 'List contacts, companies, or deals from HubSpot CRM.',
    provider: 'hubspot',
    configSchema: {
      required: ['objectType'],
      properties: {
        objectType: { type: 'string', title: 'Object Type', enum: ['contacts', 'companies', 'deals'], default: 'contacts' },
        limit: { type: 'integer', title: 'Limit', default: 20, minimum: 1, maximum: 100 },
      },
    },
  }),
  makeProviderNode({
    type: 'hubspot.search_objects',
    displayName: 'HubSpot: Search CRM Records',
    description: 'Search HubSpot contacts, companies, or deals by email or keyword.',
    provider: 'hubspot',
    configSchema: {
      required: ['objectType', 'query'],
      properties: {
        objectType: { type: 'string', title: 'Object Type', enum: ['contacts', 'companies', 'deals'], default: 'contacts' },
        query: { type: 'string', title: 'Search Query (e.g. email or name)' },
        limit: { type: 'integer', title: 'Limit', default: 10 },
      },
    },
  }),
  makeProviderNode({
    type: 'hubspot.create_contact',
    displayName: 'HubSpot: Create Contact',
    description: 'Create a contact in HubSpot CRM.',
    provider: 'hubspot',
    riskCategory: 'write',
    configSchema: {
      required: ['email'],
      properties: {
        email: { type: 'string', title: 'Email' },
        firstname: { type: 'string', title: 'First Name' },
        lastname: { type: 'string', title: 'Last Name' },
        phone: { type: 'string', title: 'Phone' },
        company: { type: 'string', title: 'Company' },
      },
    },
  }),
  makeProviderNode({
    type: 'hubspot.update_contact',
    displayName: 'HubSpot: Update Contact',
    description: 'Update an existing HubSpot CRM contact by ID.',
    provider: 'hubspot',
    riskCategory: 'write',
    configSchema: {
      required: ['contactId', 'properties'],
      properties: {
        contactId: { type: 'string', title: 'Contact ID' },
        properties: { type: 'object', title: 'Properties JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'hubspot.create_company',
    displayName: 'HubSpot: Create Company',
    description: 'Create a company record in HubSpot CRM.',
    provider: 'hubspot',
    riskCategory: 'write',
    configSchema: {
      required: ['name'],
      properties: {
        name: { type: 'string', title: 'Company Name' },
        domain: { type: 'string', title: 'Website Domain' },
        industry: { type: 'string', title: 'Industry' },
      },
    },
  }),
  makeProviderNode({
    type: 'hubspot.create_deal',
    displayName: 'HubSpot: Create Deal',
    description: 'Create a deal record in HubSpot CRM.',
    provider: 'hubspot',
    riskCategory: 'write',
    configSchema: {
      required: ['dealname'],
      properties: {
        dealname: { type: 'string', title: 'Deal Name' },
        amount: { type: 'string', title: 'Amount' },
        dealstage: { type: 'string', title: 'Deal Stage ID', default: 'appointmentscheduled' },
      },
    },
  }),

  // =========================================================================
  // 14. ZOHO CRM
  // =========================================================================
  makeProviderNode({
    type: 'zoho_crm.list_records',
    displayName: 'Zoho CRM: List Records',
    description: 'Retrieve records from a Zoho CRM module (Leads, Contacts, Accounts, Deals).',
    provider: 'zoho_crm',
    configSchema: {
      required: ['moduleName'],
      properties: {
        moduleName: { type: 'string', title: 'Module Name', enum: ['Leads', 'Contacts', 'Accounts', 'Deals'], default: 'Leads' },
        perPage: { type: 'integer', title: 'Per Page', default: 20 },
      },
    },
  }),
  makeProviderNode({
    type: 'zoho_crm.search_records',
    displayName: 'Zoho CRM: Search Records',
    description: 'Search records inside a Zoho CRM module using criteria.',
    provider: 'zoho_crm',
    configSchema: {
      required: ['moduleName', 'criteria'],
      properties: {
        moduleName: { type: 'string', title: 'Module Name', enum: ['Leads', 'Contacts', 'Accounts', 'Deals'], default: 'Leads' },
        criteria: { type: 'string', title: 'Search Criteria (e.g. (Email:equals:user@example.com))' },
      },
    },
  }),
  makeProviderNode({
    type: 'zoho_crm.create_record',
    displayName: 'Zoho CRM: Create Record',
    description: 'Create a new record in Zoho CRM.',
    provider: 'zoho_crm',
    riskCategory: 'write',
    configSchema: {
      required: ['moduleName', 'data'],
      properties: {
        moduleName: { type: 'string', title: 'Module Name', enum: ['Leads', 'Contacts', 'Accounts', 'Deals'], default: 'Leads' },
        data: { type: 'object', title: 'Record Fields JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'zoho_crm.update_record',
    displayName: 'Zoho CRM: Update Record',
    description: 'Update an existing Zoho CRM record by ID.',
    provider: 'zoho_crm',
    riskCategory: 'write',
    configSchema: {
      required: ['moduleName', 'recordId', 'data'],
      properties: {
        moduleName: { type: 'string', title: 'Module Name', enum: ['Leads', 'Contacts', 'Accounts', 'Deals'], default: 'Leads' },
        recordId: { type: 'string', title: 'Record ID' },
        data: { type: 'object', title: 'Updated Fields JSON' },
      },
    },
  }),

  // =========================================================================
  // 15. FRESHSALES
  // =========================================================================
  makeProviderNode({
    type: 'freshsales.search_records',
    displayName: 'Freshsales: Search CRM',
    description: 'Search Freshsales contacts, leads, or deals.',
    provider: 'freshsales',
    configSchema: {
      required: ['query'],
      properties: {
        query: { type: 'string', title: 'Search Query' },
        include: { type: 'string', title: 'Entity Scope', enum: ['contact', 'lead', 'deal', 'sales_account'], default: 'contact' },
      },
    },
  }),
  makeProviderNode({
    type: 'freshsales.create_record',
    displayName: 'Freshsales: Create Record',
    description: 'Create a contact, lead, or deal in Freshsales.',
    provider: 'freshsales',
    riskCategory: 'write',
    configSchema: {
      required: ['entityType', 'payload'],
      properties: {
        entityType: { type: 'string', title: 'Entity Type', enum: ['contacts', 'leads', 'deals'], default: 'contacts' },
        payload: { type: 'object', title: 'Record Fields JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'freshsales.update_record',
    displayName: 'Freshsales: Update Record',
    description: 'Update a Freshsales contact, lead, or deal.',
    provider: 'freshsales',
    riskCategory: 'write',
    configSchema: {
      required: ['entityType', 'recordId', 'payload'],
      properties: {
        entityType: { type: 'string', title: 'Entity Type', enum: ['contacts', 'leads', 'deals'], default: 'contacts' },
        recordId: { type: 'string', title: 'Record ID' },
        payload: { type: 'object', title: 'Updated Fields JSON' },
      },
    },
  }),

  // =========================================================================
  // 16. MICROSOFT ONEDRIVE
  // =========================================================================
  makeProviderNode({
    type: 'microsoft_onedrive.list_files',
    displayName: 'OneDrive: List Files',
    description: 'List files and folders inside your OneDrive root or subfolder.',
    provider: 'microsoft_onedrive',
    configSchema: {
      properties: {
        folderPath: { type: 'string', title: 'Folder Path (empty for root)' },
        top: { type: 'integer', title: 'Max Items', default: 25 },
      },
    },
  }),
  makeProviderNode({
    type: 'microsoft_onedrive.search_files',
    displayName: 'OneDrive: Search Files',
    description: 'Search files in Microsoft OneDrive.',
    provider: 'microsoft_onedrive',
    configSchema: { required: ['query'], properties: { query: { type: 'string', title: 'Search Query' } } },
  }),
  makeProviderNode({
    type: 'microsoft_onedrive.upload_file',
    displayName: 'OneDrive: Upload Text File',
    description: 'Upload a file (<= 4 MB) to OneDrive.',
    provider: 'microsoft_onedrive',
    riskCategory: 'write',
    configSchema: {
      required: ['path', 'content'],
      properties: {
        path: { type: 'string', title: 'File Path (e.g. Reports/summary.txt)' },
        content: { type: 'string', title: 'File Content' },
      },
    },
  }),
  makeProviderNode({
    type: 'microsoft_onedrive.download_file',
    displayName: 'OneDrive: Download File Content',
    description: 'Download file metadata and text content from OneDrive.',
    provider: 'microsoft_onedrive',
    configSchema: { required: ['itemId'], properties: { itemId: { type: 'string', title: 'OneDrive Item ID' } } },
  }),
  makeProviderNode({
    type: 'microsoft_onedrive.create_folder',
    displayName: 'OneDrive: Create Folder',
    description: 'Create a folder in Microsoft OneDrive.',
    provider: 'microsoft_onedrive',
    riskCategory: 'write',
    configSchema: {
      required: ['folderName'],
      properties: {
        parentPath: { type: 'string', title: 'Parent Path (optional)' },
        folderName: { type: 'string', title: 'Folder Name' },
      },
    },
  }),

  // =========================================================================
  // 17. DROPBOX
  // =========================================================================
  makeProviderNode({
    type: 'dropbox.list_folder',
    displayName: 'Dropbox: List Folder',
    description: 'List files and folders inside a Dropbox path.',
    provider: 'dropbox',
    configSchema: { properties: { path: { type: 'string', title: 'Folder Path (empty for root)', default: '' } } },
  }),
  makeProviderNode({
    type: 'dropbox.search_files',
    displayName: 'Dropbox: Search Files',
    description: 'Search files in Dropbox by keyword.',
    provider: 'dropbox',
    configSchema: {
      required: ['query'],
      properties: {
        query: { type: 'string', title: 'Search Query' },
        path: { type: 'string', title: 'Folder Scope (optional)' },
      },
    },
  }),
  makeProviderNode({
    type: 'dropbox.upload_file',
    displayName: 'Dropbox: Upload File',
    description: 'Upload content to a file path in Dropbox.',
    provider: 'dropbox',
    riskCategory: 'write',
    configSchema: {
      required: ['path', 'content'],
      properties: {
        path: { type: 'string', title: 'Target Path (must start with /)' },
        content: { type: 'string', title: 'File Content' },
        mode: { type: 'string', title: 'Write Mode', enum: ['add', 'overwrite'], default: 'overwrite' },
      },
    },
  }),
  makeProviderNode({
    type: 'dropbox.download_file',
    displayName: 'Dropbox: Download File',
    description: 'Download text file contents from Dropbox.',
    provider: 'dropbox',
    configSchema: { required: ['path'], properties: { path: { type: 'string', title: 'File Path (starts with /)' } } },
  }),
  makeProviderNode({
    type: 'dropbox.create_folder',
    displayName: 'Dropbox: Create Folder',
    description: 'Create a folder in Dropbox.',
    provider: 'dropbox',
    riskCategory: 'write',
    configSchema: { required: ['path'], properties: { path: { type: 'string', title: 'Folder Path (starts with /)' } } },
  }),
  makeProviderNode({
    type: 'dropbox.create_shared_link',
    displayName: 'Dropbox: Create Shared Link',
    description: 'Create or retrieve a Dropbox shared link for a file or folder.',
    provider: 'dropbox',
    riskCategory: 'write',
    configSchema: { required: ['path'], properties: { path: { type: 'string', title: 'File or Folder Path' } } },
  }),

  // =========================================================================
  // 18. BOX
  // =========================================================================
  makeProviderNode({
    type: 'box.list_folder',
    displayName: 'Box: List Folder Items',
    description: 'List files and folders inside a Box folder ID (0 for root).',
    provider: 'box',
    configSchema: {
      properties: { folderId: { type: 'string', title: 'Folder ID (0 = root)', default: '0' } },
    },
  }),
  makeProviderNode({
    type: 'box.search_files',
    displayName: 'Box: Search Files',
    description: 'Search files and folders in Box.',
    provider: 'box',
    configSchema: { required: ['query'], properties: { query: { type: 'string', title: 'Search Query' } } },
  }),
  makeProviderNode({
    type: 'box.upload_file',
    displayName: 'Box: Upload File',
    description: 'Upload content to a Box folder.',
    provider: 'box',
    riskCategory: 'write',
    configSchema: {
      required: ['folderId', 'fileName', 'content'],
      properties: {
        folderId: { type: 'string', title: 'Folder ID', default: '0' },
        fileName: { type: 'string', title: 'File Name' },
        content: { type: 'string', title: 'File Content' },
      },
    },
  }),
  makeProviderNode({
    type: 'box.download_file',
    displayName: 'Box: Download File',
    description: 'Download text contents of a Box file ID.',
    provider: 'box',
    configSchema: { required: ['fileId'], properties: { fileId: { type: 'string', title: 'Box File ID' } } },
  }),
  makeProviderNode({
    type: 'box.create_folder',
    displayName: 'Box: Create Folder',
    description: 'Create a folder in Box.',
    provider: 'box',
    riskCategory: 'write',
    configSchema: {
      required: ['name'],
      properties: {
        parentFolderId: { type: 'string', title: 'Parent Folder ID', default: '0' },
        name: { type: 'string', title: 'Folder Name' },
      },
    },
  }),
  makeProviderNode({
    type: 'box.create_shared_link',
    displayName: 'Box: Create Shared Link',
    description: 'Generate a Box shared link for a file.',
    provider: 'box',
    riskCategory: 'write',
    configSchema: {
      required: ['fileId'],
      properties: {
        fileId: { type: 'string', title: 'Box File ID' },
        access: { type: 'string', title: 'Link Access', enum: ['open', 'company', 'collaborators'], default: 'company' },
      },
    },
  }),

  // =========================================================================
  // 19. MIRO
  // =========================================================================
  makeProviderNode({
    type: 'miro.list_boards',
    displayName: 'Miro: List Boards',
    description: 'List Miro boards available to the connected user.',
    provider: 'miro',
    configSchema: { properties: { query: { type: 'string', title: 'Search Query (optional)' } } },
  }),
  makeProviderNode({
    type: 'miro.list_items',
    displayName: 'Miro: List Board Items',
    description: 'List items (sticky notes, cards, shapes) on a Miro board.',
    provider: 'miro',
    configSchema: {
      required: ['boardId'],
      properties: {
        boardId: { type: 'string', title: 'Miro Board ID' },
        type: { type: 'string', title: 'Item Type Filter (optional)' },
      },
    },
  }),
  makeProviderNode({
    type: 'miro.create_sticky_note',
    displayName: 'Miro: Create Sticky Note',
    description: 'Create a sticky note item on a Miro board.',
    provider: 'miro',
    riskCategory: 'write',
    configSchema: {
      required: ['boardId', 'content'],
      properties: {
        boardId: { type: 'string', title: 'Miro Board ID' },
        content: { type: 'string', title: 'Sticky Note Text' },
        shape: { type: 'string', title: 'Shape', enum: ['square', 'rectangle'], default: 'square' },
        fillColor: { type: 'string', title: 'Fill Color', enum: ['light_yellow', 'light_blue', 'light_green', 'light_pink'], default: 'light_yellow' },
      },
    },
  }),
  makeProviderNode({
    type: 'miro.update_item',
    displayName: 'Miro: Update Sticky Note / Item',
    description: 'Update content of a Miro sticky note or card.',
    provider: 'miro',
    riskCategory: 'write',
    configSchema: {
      required: ['boardId', 'itemId', 'content'],
      properties: {
        boardId: { type: 'string', title: 'Board ID' },
        itemId: { type: 'string', title: 'Item ID' },
        content: { type: 'string', title: 'Updated Text' },
      },
    },
  }),

  // =========================================================================
  // 20. SUPABASE
  // =========================================================================
  makeProviderNode({
    type: 'supabase.list_tables',
    displayName: 'Supabase: List Schema Tables',
    description: 'Retrieve exposed OpenAPI table definitions from Supabase PostgREST.',
    provider: 'supabase',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'supabase.select_rows',
    displayName: 'Supabase: Select Rows',
    description: 'Query rows safely from a Supabase table via PostgREST.',
    provider: 'supabase',
    configSchema: {
      required: ['table'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        select: { type: 'string', title: 'Columns', default: '*' },
        filters: { type: 'object', title: 'Equality Filters JSON' },
        limit: { type: 'integer', title: 'Max Rows', default: 50, minimum: 1, maximum: 500 },
      },
    },
  }),
  makeProviderNode({
    type: 'supabase.insert_rows',
    displayName: 'Supabase: Insert Rows',
    description: 'Insert one or more records into a Supabase table.',
    provider: 'supabase',
    riskCategory: 'write',
    configSchema: {
      required: ['table', 'rows'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        rows: { type: 'object', title: 'Row Object or Array JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'supabase.update_rows',
    displayName: 'Supabase: Update Rows',
    description: 'Update rows matching equality filters in Supabase.',
    provider: 'supabase',
    riskCategory: 'write',
    configSchema: {
      required: ['table', 'values', 'match'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        values: { type: 'object', title: 'Updated Fields JSON' },
        match: { type: 'object', title: 'Match Criteria JSON (required)' },
      },
    },
  }),

  // =========================================================================
  // 21. POSTGRESQL
  // =========================================================================
  makeProviderNode({
    type: 'postgresql.list_tables',
    displayName: 'PostgreSQL: List Tables',
    description: 'Inspect tables and views in a PostgreSQL schema.',
    provider: 'postgresql',
    configSchema: {
      properties: { schema: { type: 'string', title: 'Schema Name', default: 'public' } },
    },
  }),
  makeProviderNode({
    type: 'postgresql.execute_query',
    displayName: 'PostgreSQL: Execute Parameterized Query',
    description: 'Run parameterized SELECT/DML queries ($1, $2). DDL commands are blocked.',
    provider: 'postgresql',
    riskCategory: 'read_only',
    configSchema: {
      required: ['sql'],
      properties: {
        sql: { type: 'string', title: 'Parameterized SQL ($1, $2)' },
        params: { type: 'array', title: 'Query Parameters Array', default: [] },
        allowWrite: { type: 'boolean', title: 'Allow INSERT/UPDATE/DELETE (Requires Read & Write integration)', default: false },
      },
    },
  }),
  makeProviderNode({
    type: 'postgresql.insert_row',
    displayName: 'PostgreSQL: Insert Row',
    description: 'Insert a row safely into a PostgreSQL table using parameterized bindings.',
    provider: 'postgresql',
    riskCategory: 'write',
    configSchema: {
      required: ['table', 'data'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        data: { type: 'object', title: 'Column/Value Map JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'postgresql.update_rows',
    displayName: 'PostgreSQL: Update Rows',
    description: 'Update rows matching a safe parameterized column predicate.',
    provider: 'postgresql',
    riskCategory: 'write',
    configSchema: {
      required: ['table', 'data', 'whereColumn', 'whereValue'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        data: { type: 'object', title: 'Updated Columns JSON' },
        whereColumn: { type: 'string', title: 'Filter Column' },
        whereValue: { type: 'string', title: 'Filter Value' },
      },
    },
  }),
  makeProviderNode({
    type: 'postgresql.delete_rows',
    displayName: 'PostgreSQL: Delete Rows',
    description: 'Delete rows matching an explicit parameterized column filter.',
    provider: 'postgresql',
    riskCategory: 'privileged_db',
    configSchema: {
      required: ['table', 'whereColumn', 'whereValue'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        whereColumn: { type: 'string', title: 'Filter Column' },
        whereValue: { type: 'string', title: 'Filter Value' },
      },
    },
  }),

  // =========================================================================
  // 22. MYSQL / TIDB
  // =========================================================================
  makeProviderNode({
    type: 'mysql.list_tables',
    displayName: 'MySQL: List Tables',
    description: 'Retrieve table metadata from the connected MySQL database.',
    provider: 'mysql',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'mysql.execute_query',
    displayName: 'MySQL: Execute Parameterized Query',
    description: 'Execute parameterized SQL queries (?) against MySQL with timeout and row limits.',
    provider: 'mysql',
    configSchema: {
      required: ['sql'],
      properties: {
        sql: { type: 'string', title: 'Parameterized SQL (?)' },
        params: { type: 'array', title: 'Query Parameters Array', default: [] },
        allowWrite: { type: 'boolean', title: 'Allow INSERT/UPDATE/DELETE', default: false },
      },
    },
  }),
  makeProviderNode({
    type: 'mysql.insert_row',
    displayName: 'MySQL: Insert Row',
    description: 'Insert a row safely into a MySQL table.',
    provider: 'mysql',
    riskCategory: 'write',
    configSchema: {
      required: ['table', 'data'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        data: { type: 'object', title: 'Column/Value Map JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'mysql.update_rows',
    displayName: 'MySQL: Update Rows',
    description: 'Update rows matching a parameterized column condition in MySQL.',
    provider: 'mysql',
    riskCategory: 'write',
    configSchema: {
      required: ['table', 'data', 'whereColumn', 'whereValue'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        data: { type: 'object', title: 'Updated Columns JSON' },
        whereColumn: { type: 'string', title: 'Filter Column' },
        whereValue: { type: 'string', title: 'Filter Value' },
      },
    },
  }),
  makeProviderNode({
    type: 'mysql.delete_rows',
    displayName: 'MySQL: Delete Rows',
    description: 'Delete rows matching an explicit parameterized filter in MySQL.',
    provider: 'mysql',
    riskCategory: 'privileged_db',
    configSchema: {
      required: ['table', 'whereColumn', 'whereValue'],
      properties: {
        table: { type: 'string', title: 'Table Name' },
        whereColumn: { type: 'string', title: 'Filter Column' },
        whereValue: { type: 'string', title: 'Filter Value' },
      },
    },
  }),

  // =========================================================================
  // 23. FIREBASE (FIRESTORE)
  // =========================================================================
  makeProviderNode({
    type: 'firebase.query_collection',
    displayName: 'Firebase: Query Firestore Collection',
    description: 'List or filter documents from a Cloud Firestore collection.',
    provider: 'firebase',
    configSchema: {
      required: ['collectionPath'],
      properties: {
        collectionPath: { type: 'string', title: 'Collection Path' },
        fieldPath: { type: 'string', title: 'Filter Field (optional)' },
        opStr: { type: 'string', title: 'Operator', enum: ['==', '>', '>=', '<', '<='], default: '==' },
        value: { type: 'string', title: 'Filter Value' },
        limit: { type: 'integer', title: 'Limit', default: 50, minimum: 1, maximum: 500 },
      },
    },
  }),
  makeProviderNode({
    type: 'firebase.get_document',
    displayName: 'Firebase: Get Firestore Document',
    description: 'Retrieve a single Cloud Firestore document by path.',
    provider: 'firebase',
    configSchema: { required: ['documentPath'], properties: { documentPath: { type: 'string', title: 'Document Path (collection/docId)' } } },
  }),
  makeProviderNode({
    type: 'firebase.create_document',
    displayName: 'Firebase: Create Firestore Document',
    description: 'Create a new document inside a Cloud Firestore collection.',
    provider: 'firebase',
    riskCategory: 'write',
    configSchema: {
      required: ['collectionPath', 'data'],
      properties: {
        collectionPath: { type: 'string', title: 'Collection Path' },
        documentId: { type: 'string', title: 'Document ID (optional auto-ID)' },
        data: { type: 'object', title: 'Document Data JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'firebase.update_document',
    displayName: 'Firebase: Update Firestore Document',
    description: 'Update fields on an existing Firestore document.',
    provider: 'firebase',
    riskCategory: 'write',
    configSchema: {
      required: ['documentPath', 'data'],
      properties: {
        documentPath: { type: 'string', title: 'Document Path (collection/docId)' },
        data: { type: 'object', title: 'Updated Fields JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'firebase.delete_document',
    displayName: 'Firebase: Delete Firestore Document',
    description: 'Delete a document from Cloud Firestore.',
    provider: 'firebase',
    riskCategory: 'privileged_db',
    configSchema: { required: ['documentPath'], properties: { documentPath: { type: 'string', title: 'Document Path (collection/docId)' } } },
  }),

  // =========================================================================
  // 24. MONGODB ATLAS
  // =========================================================================
  makeProviderNode({
    type: 'mongodb_atlas.list_collections',
    displayName: 'MongoDB: List Collections',
    description: 'List collections in the connected MongoDB Atlas database.',
    provider: 'mongodb_atlas',
    configSchema: { properties: { database: { type: 'string', title: 'Database Name (optional override)' } } },
  }),
  makeProviderNode({
    type: 'mongodb_atlas.find_documents',
    displayName: 'MongoDB: Find Documents',
    description: 'Query documents from a MongoDB collection with bounded result limit.',
    provider: 'mongodb_atlas',
    configSchema: {
      required: ['collection'],
      properties: {
        database: { type: 'string', title: 'Database Name (optional)' },
        collection: { type: 'string', title: 'Collection Name' },
        filter: { type: 'object', title: 'Query Filter JSON', default: {} },
        limit: { type: 'integer', title: 'Max Documents', default: 50, minimum: 1, maximum: 500 },
      },
    },
  }),
  makeProviderNode({
    type: 'mongodb_atlas.aggregate',
    displayName: 'MongoDB: Run Aggregation Pipeline',
    description: 'Execute a read-only MongoDB aggregation pipeline ($out and $merge blocked).',
    provider: 'mongodb_atlas',
    configSchema: {
      required: ['collection', 'pipeline'],
      properties: {
        database: { type: 'string', title: 'Database Name (optional)' },
        collection: { type: 'string', title: 'Collection Name' },
        pipeline: { type: 'array', title: 'Pipeline Stages Array' },
      },
    },
  }),
  makeProviderNode({
    type: 'mongodb_atlas.insert_document',
    displayName: 'MongoDB: Insert Document',
    description: 'Insert a document into a MongoDB collection.',
    provider: 'mongodb_atlas',
    riskCategory: 'write',
    configSchema: {
      required: ['collection', 'document'],
      properties: {
        database: { type: 'string', title: 'Database Name (optional)' },
        collection: { type: 'string', title: 'Collection Name' },
        document: { type: 'object', title: 'Document JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'mongodb_atlas.update_document',
    displayName: 'MongoDB: Update Documents',
    description: 'Update documents matching a non-empty filter in MongoDB.',
    provider: 'mongodb_atlas',
    riskCategory: 'write',
    configSchema: {
      required: ['collection', 'filter', 'update'],
      properties: {
        database: { type: 'string', title: 'Database Name (optional)' },
        collection: { type: 'string', title: 'Collection Name' },
        filter: { type: 'object', title: 'Match Filter JSON' },
        update: { type: 'object', title: 'Update Fields ($set payload) JSON' },
      },
    },
  }),
  makeProviderNode({
    type: 'mongodb_atlas.delete_document',
    displayName: 'MongoDB: Delete Documents',
    description: 'Delete documents matching a non-empty filter in MongoDB.',
    provider: 'mongodb_atlas',
    riskCategory: 'privileged_db',
    configSchema: {
      required: ['collection', 'filter'],
      properties: {
        database: { type: 'string', title: 'Database Name (optional)' },
        collection: { type: 'string', title: 'Collection Name' },
        filter: { type: 'object', title: 'Match Filter JSON' },
      },
    },
  }),

  // =========================================================================
  // 25. REDIS
  // =========================================================================
  makeProviderNode({
    type: 'redis.get_key',
    displayName: 'Redis: Get Key',
    description: 'Read a string value from Redis using GET.',
    provider: 'redis',
    configSchema: { required: ['key'], properties: { key: { type: 'string', title: 'Key Name' } } },
  }),
  makeProviderNode({
    type: 'redis.set_key',
    displayName: 'Redis: Set Key',
    description: 'Write a string key with optional TTL expiration in Redis.',
    provider: 'redis',
    riskCategory: 'write',
    configSchema: {
      required: ['key', 'value'],
      properties: {
        key: { type: 'string', title: 'Key Name' },
        value: { type: 'string', title: 'Value' },
        ttlSeconds: { type: 'integer', title: 'Expiration Seconds (optional)', minimum: 1 },
      },
    },
  }),
  makeProviderNode({
    type: 'redis.delete_key',
    displayName: 'Redis: Delete Key',
    description: 'Delete a specific key in Redis (DEL).',
    provider: 'redis',
    riskCategory: 'write',
    configSchema: { required: ['key'], properties: { key: { type: 'string', title: 'Key Name' } } },
  }),
  makeProviderNode({
    type: 'redis.key_metadata',
    displayName: 'Redis: Get Key Metadata',
    description: 'Retrieve TYPE and TTL metadata for a Redis key.',
    provider: 'redis',
    configSchema: { required: ['key'], properties: { key: { type: 'string', title: 'Key Name' } } },
  }),
  makeProviderNode({
    type: 'redis.hash_operation',
    displayName: 'Redis: Hash Operation',
    description: 'Perform safe hash commands (hget, hgetall, hset, hdel) on a Redis key.',
    provider: 'redis',
    riskCategory: 'write',
    configSchema: {
      required: ['operation', 'key'],
      properties: {
        operation: { type: 'string', title: 'Command', enum: ['hget', 'hgetall', 'hset', 'hdel'], default: 'hgetall' },
        key: { type: 'string', title: 'Hash Key' },
        field: { type: 'string', title: 'Field Name' },
        value: { type: 'string', title: 'Field Value (for hset)' },
      },
    },
  }),
  makeProviderNode({
    type: 'redis.list_operation',
    displayName: 'Redis: List Operation',
    description: 'Perform safe list commands (lrange, lpush, rpush, llen) on a Redis key.',
    provider: 'redis',
    riskCategory: 'write',
    configSchema: {
      required: ['operation', 'key'],
      properties: {
        operation: { type: 'string', title: 'Command', enum: ['lrange', 'lpush', 'rpush', 'llen'], default: 'lrange' },
        key: { type: 'string', title: 'List Key' },
        value: { type: 'string', title: 'Item Value (for lpush/rpush)' },
        start: { type: 'integer', title: 'Range Start', default: 0 },
        stop: { type: 'integer', title: 'Range Stop', default: 49 },
      },
    },
  }),

  // =========================================================================
  // 26. GOOGLE BIGQUERY
  // =========================================================================
  makeProviderNode({
    type: 'google_bigquery.list_datasets',
    displayName: 'BigQuery: List Datasets',
    description: 'List BigQuery datasets in the connected GCP project.',
    provider: 'google_bigquery',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'google_bigquery.list_tables',
    displayName: 'BigQuery: List Tables',
    description: 'List tables inside a BigQuery dataset.',
    provider: 'google_bigquery',
    configSchema: { required: ['datasetId'], properties: { datasetId: { type: 'string', title: 'Dataset ID' } } },
  }),
  makeProviderNode({
    type: 'google_bigquery.execute_query',
    displayName: 'BigQuery: Execute Parameterized SQL',
    description: 'Run Standard SQL on BigQuery with job polling and maximumBytesBilled quota safety.',
    provider: 'google_bigquery',
    configSchema: {
      required: ['sql'],
      properties: {
        sql: { type: 'string', title: 'Standard SQL Query' },
        queryParameters: { type: 'array', title: 'BigQuery Named QueryParameters JSON', default: [] },
        maximumBytesBilled: { type: 'string', title: 'Max Bytes Billed Guard', default: '1073741824' },
      },
    },
  }),

  // =========================================================================
  // 27. TALLY FORMS
  // =========================================================================
  makeProviderNode({
    type: 'tally.list_forms',
    displayName: 'Tally: List Forms',
    description: 'Retrieve Tally forms belonging to the connected account.',
    provider: 'tally',
    configSchema: { properties: { limit: { type: 'integer', title: 'Limit', default: 25 } } },
  }),
  makeProviderNode({
    type: 'tally.list_submissions',
    displayName: 'Tally: List Form Submissions',
    description: 'Retrieve submissions for a specific Tally form.',
    provider: 'tally',
    configSchema: {
      required: ['formId'],
      properties: {
        formId: { type: 'string', title: 'Tally Form ID' },
        page: { type: 'integer', title: 'Page', default: 1 },
      },
    },
  }),
  makeProviderNode({
    type: 'tally.get_submission',
    displayName: 'Tally: Get Submission Details',
    description: 'Fetch detailed answers for one Tally form submission.',
    provider: 'tally',
    configSchema: {
      required: ['formId', 'submissionId'],
      properties: {
        formId: { type: 'string', title: 'Tally Form ID' },
        submissionId: { type: 'string', title: 'Submission ID' },
      },
    },
  }),

  // =========================================================================
  // 28. ZOHO BOOKS
  // =========================================================================
  makeProviderNode({
    type: 'zoho_books.list_organizations',
    displayName: 'Zoho Books: List Organizations',
    description: 'List Zoho Books organizations linked to your account.',
    provider: 'zoho_books',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'zoho_books.list_contacts',
    displayName: 'Zoho Books: List Customers / Vendors',
    description: 'List customers or vendors in a Zoho Books organization.',
    provider: 'zoho_books',
    configSchema: {
      properties: {
        organizationId: { type: 'string', title: 'Organization ID' },
        contactType: { type: 'string', title: 'Contact Type', enum: ['customer', 'vendor', 'all'], default: 'customer' },
      },
    },
  }),
  makeProviderNode({
    type: 'zoho_books.list_invoices',
    displayName: 'Zoho Books: List Invoices',
    description: 'Retrieve invoices from Zoho Books.',
    provider: 'zoho_books',
    configSchema: {
      properties: {
        organizationId: { type: 'string', title: 'Organization ID' },
        status: { type: 'string', title: 'Status Filter (optional)' },
      },
    },
  }),
  makeProviderNode({
    type: 'zoho_books.get_invoice',
    displayName: 'Zoho Books: Get Invoice',
    description: 'Retrieve full invoice details from Zoho Books.',
    provider: 'zoho_books',
    configSchema: {
      required: ['invoiceId'],
      properties: {
        organizationId: { type: 'string', title: 'Organization ID' },
        invoiceId: { type: 'string', title: 'Invoice ID' },
      },
    },
  }),
  makeProviderNode({
    type: 'zoho_books.list_expenses',
    displayName: 'Zoho Books: List Expenses',
    description: 'Retrieve recorded expenses in Zoho Books.',
    provider: 'zoho_books',
    configSchema: { properties: { organizationId: { type: 'string', title: 'Organization ID' } } },
  }),
  makeProviderNode({
    type: 'zoho_books.create_invoice',
    displayName: 'Zoho Books: Create Invoice',
    description: 'Create an invoice in Zoho Books (no automatic duplicate retry).',
    provider: 'zoho_books',
    riskCategory: 'write',
    supportsRetry: false,
    supportsIdempotency: false,
    configSchema: {
      required: ['customerId', 'lineItems'],
      properties: {
        organizationId: { type: 'string', title: 'Organization ID' },
        customerId: { type: 'string', title: 'Customer ID' },
        lineItems: { type: 'array', title: 'Line Items Array' },
        date: { type: 'string', title: 'Invoice Date (YYYY-MM-DD)' },
        dueDate: { type: 'string', title: 'Due Date (YYYY-MM-DD)' },
      },
    },
  }),
  makeProviderNode({
    type: 'zoho_books.update_invoice',
    displayName: 'Zoho Books: Update Invoice',
    description: 'Update an existing Zoho Books invoice.',
    provider: 'zoho_books',
    riskCategory: 'write',
    supportsRetry: false,
    supportsIdempotency: false,
    configSchema: {
      required: ['invoiceId', 'payload'],
      properties: {
        organizationId: { type: 'string', title: 'Organization ID' },
        invoiceId: { type: 'string', title: 'Invoice ID' },
        payload: { type: 'object', title: 'Invoice Update Fields JSON' },
      },
    },
  }),

  // =========================================================================
  // 29. GOOGLE GEMINI (AI PROVIDER)
  // =========================================================================
  makeProviderNode({
    type: 'google_gemini.list_models',
    displayName: 'Google Gemini: List Available Models',
    description: 'Retrieve active Gemini models compatible with your configured API key.',
    provider: 'google_gemini',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'google_gemini.generate_text',
    displayName: 'Google Gemini: Generate Text',
    description: 'Generate text using a configured Google Gemini API key and model.',
    provider: 'google_gemini',
    configSchema: {
      required: ['prompt'],
      properties: {
        model: { type: 'string', title: 'Model Name', default: 'gemini-2.5-flash' },
        prompt: { type: 'string', title: 'Prompt' },
        systemInstruction: { type: 'string', title: 'System Instruction' },
        temperature: { type: 'number', title: 'Temperature', default: 0.2, minimum: 0, maximum: 2 },
        maxOutputTokens: { type: 'integer', title: 'Max Output Tokens', default: 2048 },
      },
    },
  }),
  makeProviderNode({
    type: 'google_gemini.generate_structured',
    displayName: 'Google Gemini: Structured JSON Output',
    description: 'Generate validated JSON matching a schema using Google Gemini.',
    provider: 'google_gemini',
    configSchema: {
      required: ['prompt', 'responseSchema'],
      properties: {
        model: { type: 'string', title: 'Model Name', default: 'gemini-2.5-flash' },
        prompt: { type: 'string', title: 'Prompt' },
        responseSchema: { type: 'object', title: 'JSON Response Schema' },
        temperature: { type: 'number', title: 'Temperature', default: 0.1 },
      },
    },
  }),

  // =========================================================================
  // 30. GROQ (AI PROVIDER)
  // =========================================================================
  makeProviderNode({
    type: 'groq.list_models',
    displayName: 'Groq: List Available Models',
    description: 'Retrieve live models available on your Groq API key.',
    provider: 'groq',
    configSchema: { properties: {} },
  }),
  makeProviderNode({
    type: 'groq.generate_text',
    displayName: 'Groq: Generate Text',
    description: 'Generate ultra-fast completions using a configured Groq API key and model.',
    provider: 'groq',
    configSchema: {
      required: ['prompt'],
      properties: {
        model: { type: 'string', title: 'Model Name', default: 'llama-3.3-70b-versatile' },
        prompt: { type: 'string', title: 'Prompt' },
        systemPrompt: { type: 'string', title: 'System Prompt' },
        temperature: { type: 'number', title: 'Temperature', default: 0.2, minimum: 0, maximum: 2 },
        maxTokens: { type: 'integer', title: 'Max Tokens', default: 2048 },
      },
    },
  }),
  makeProviderNode({
    type: 'groq.generate_structured',
    displayName: 'Groq: Structured JSON Output',
    description: 'Generate structured JSON output via Groq JSON mode.',
    provider: 'groq',
    configSchema: {
      required: ['prompt', 'responseSchema'],
      properties: {
        model: { type: 'string', title: 'Model Name', default: 'llama-3.3-70b-versatile' },
        prompt: { type: 'string', title: 'Prompt' },
        responseSchema: { type: 'object', title: 'JSON Response Schema' },
        temperature: { type: 'number', title: 'Temperature', default: 0.1 },
      },
    },
  }),
];
