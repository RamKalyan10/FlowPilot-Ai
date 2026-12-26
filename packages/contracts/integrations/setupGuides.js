/**
 * End-User Connection Guides + Visual Screen References for all 36 FlowPilot Integrations.
 * Written strictly for FlowPilot users connecting their own accounts, tokens, or databases.
 */

const guide = (portalName, portalUrl, summary, steps, extra = {}) => ({
  portalName,
  portalUrl,
  summary,
  steps,
  navigationPath: extra.navigationPath || [],
  tokenPreview: extra.tokenPreview || null,
  uiMock: extra.uiMock || null,
});

export const PROVIDER_SETUP_GUIDES = {
  // =========================================================================
  // OAUTH 2.0 CONNECTORS (END-USER 1-CLICK SIGN-IN FLOWS)
  // =========================================================================
  google: guide(
    'Google Account Permissions',
    'https://myaccount.google.com/permissions',
    'Sign in with your Google account in one click to connect Gmail, Google Sheets, Calendar, and Drive.',
    [
      'Click Connect on the Google Workspace card in FlowPilot.',
      'Choose the Gmail or Google Workspace account you want to automate.',
      'If prompted during Testing mode, click Continue / Allow so FlowPilot can request Gmail, Drive, Sheets, and Calendar permissions.',
      'Make sure the permission checkboxes (Gmail, Sheets, Calendar, Drive) are checked and click Continue.',
      'Once redirected back to FlowPilot, click Manage anytime to restrict specific access (e.g. Mail Read vs Mail Send vs Mail Delete).',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Sign in with Google', 'Allow Permissions', 'Connected'],
      tokenPreview: '1-Click Google Sign-In (No API Key Needed)',
      uiMock: {
        addressBar: 'accounts.google.com/o/oauth2/v2/auth',
        tabs: ['Choose Account', 'Review Permissions', 'Confirm'],
        activeTab: 'Review Permissions',
        primaryButton: 'Continue',
        highlights: [
          { area: 'Account selection', action: 'Sign in with your personal Gmail or Google Workspace email' },
          { area: 'Permissions screen', action: 'Check Gmail, Drive, Sheets & Calendar boxes -> click Continue' },
        ],
      },
    }
  ),
  github: guide(
    'GitHub Authorized Apps',
    'https://github.com/settings/applications',
    'Authorize your GitHub account in one click to access repositories, issues, pull requests, and webhooks.',
    [
      'Click Connect on the GitHub card in FlowPilot.',
      'Sign in to your GitHub account if not already logged in.',
      'If you belong to GitHub Organizations and want to automate their private repos, click "Grant" next to each organization on the authorization screen.',
      'Click Authorize to return to FlowPilot — you can manage read/write/webhook access under Manage.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'GitHub OAuth Screen', 'Grant Orgs (optional)', 'Authorize'],
      tokenPreview: '1-Click GitHub Sign-In (No Token Needed)',
      uiMock: {
        addressBar: 'github.com/login/oauth/authorize',
        tabs: ['Repositories', 'Organization Access', 'Webhooks'],
        activeTab: 'Organization Access',
        primaryButton: 'Authorize FlowPilot',
        highlights: [
          { area: 'Organization access', action: 'Click Grant next to any orgs whose private repos you want to automate' },
          { area: 'Done', action: 'Redirects back to FlowPilot automatically' },
        ],
      },
    }
  ),
  slack: guide(
    'Slack App Directory',
    'https://slack.com/apps',
    'Install FlowPilot into your Slack workspace in one click to post channel messages and react to Slack events.',
    [
      'Click Connect on the Slack card in FlowPilot.',
      'In the top-right corner of the Slack authorization page, pick the Slack workspace you want to connect.',
      'Review the channel and messaging permissions and click Allow.',
      'In Slack, type /invite @FlowPilot inside any private channel you want workflows to post into or read.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Choose Slack Workspace', 'Click Allow', '/invite in private channels'],
      tokenPreview: '1-Click Slack Workspace Install',
      uiMock: {
        addressBar: 'slack.com/oauth/v2/authorize',
        tabs: ['Workspace Picker', 'Bot Permissions', 'Allow'],
        activeTab: 'Bot Permissions',
        primaryButton: 'Allow',
        highlights: [
          { area: 'Top-right dropdown', action: 'Verify the correct Slack workspace is selected' },
          { area: 'Private Slack channels', action: 'Run /invite @FlowPilot in Slack so workflows can post there' },
        ],
      },
    }
  ),
  microsoft_outlook: guide(
    'Microsoft Account Consent',
    'https://account.live.com/consent/Manage',
    'Sign in with your personal Outlook/Hotmail or work Microsoft 365 account to automate emails and calendar events.',
    [
      'Click Connect on the Microsoft Outlook card in FlowPilot.',
      'Sign in with your Outlook, Hotmail, Live, or Microsoft 365 email address.',
      'Review the Mail and Calendar permissions and click Accept / Yes.',
      'Once returned to FlowPilot, open Manage anytime to toggle Mail Read, Mail Write, or Calendar permissions.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Microsoft Sign-In', 'Accept Permissions'],
      tokenPreview: '1-Click Microsoft Sign-In',
      uiMock: {
        addressBar: 'login.microsoftonline.com',
        tabs: ['Sign in', 'Permissions requested', 'Connected'],
        activeTab: 'Permissions requested',
        primaryButton: 'Accept',
        highlights: [
          { area: 'Personal or Work account', action: 'Sign in with @outlook.com, @hotmail.com, or M365 work email' },
        ],
      },
    }
  ),
  zoom: guide(
    'Zoom Installed Apps',
    'https://marketplace.zoom.us/user/installed',
    'Sign in with your Zoom account to inspect profile details, list meetings, and schedule meetings.',
    [
      'Click Connect on the Zoom card in FlowPilot.',
      'Log in to your Zoom account (Free/Basic or paid Pro/Business).',
      'Check the permission authorization box and click Allow.',
      'Note: Free/Basic Zoom accounts support user info, listing meetings, and scheduling standard meetings; cloud recordings require a paid Zoom plan.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Zoom Sign-In', 'Allow Access'],
      tokenPreview: '1-Click Zoom Sign-In',
      uiMock: {
        addressBar: 'zoom.us/oauth/authorize',
        tabs: ['Sign in', 'Authorize App', 'Connected'],
        activeTab: 'Authorize App',
        primaryButton: 'Allow',
        highlights: [
          { area: 'Zoom Account', action: 'Authorize meeting & profile scopes to return to FlowPilot' },
        ],
      },
    }
  ),
  zoho_crm: guide(
    'Zoho Accounts',
    'https://accounts.zoho.in/',
    'Sign in with your Zoho CRM account to read, search, create, and update leads, contacts, and deals.',
    [
      'Click Connect on the Zoho CRM card in FlowPilot.',
      'Log in with your Zoho CRM account (matching your Zoho region, e.g. zoho.in or zoho.com).',
      'Review the CRM module access scopes and click Accept.',
      'You will be returned to FlowPilot automatically with CRM read/write controls ready under Manage.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Zoho Sign-In', 'Accept CRM Scopes'],
      tokenPreview: '1-Click Zoho CRM Sign-In',
      uiMock: {
        addressBar: 'accounts.zoho.in/oauth/v2/auth',
        tabs: ['Zoho Sign-In', 'Grant Access', 'Connected'],
        activeTab: 'Grant Access',
        primaryButton: 'Accept',
        highlights: [
          { area: 'Zoho CRM Region', action: 'Ensure your Zoho account matches the active region (.in / .com / .eu)' },
        ],
      },
    }
  ),
  microsoft_onedrive: guide(
    'Microsoft Account Consent',
    'https://account.live.com/consent/Manage',
    'Sign in with your Microsoft account to browse, upload, download, and organize OneDrive files.',
    [
      'Click Connect on the OneDrive card in FlowPilot.',
      'Sign in with your personal Microsoft or Microsoft 365 account.',
      'Click Accept to allow FlowPilot to read and upload files in your OneDrive.',
      'Use Manage on the card anytime to switch between Read-Only and Read & Write file permissions.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Microsoft Sign-In', 'Accept File Access'],
      tokenPreview: '1-Click Microsoft OneDrive Sign-In',
      uiMock: {
        addressBar: 'login.microsoftonline.com',
        tabs: ['Sign in', 'OneDrive Access', 'Connected'],
        activeTab: 'OneDrive Access',
        primaryButton: 'Accept',
        highlights: [
          { area: 'File Permissions', action: 'Approve Files.ReadWrite to enable reading and uploading files' },
        ],
      },
    }
  ),
  dropbox: guide(
    'Dropbox Connected Apps',
    'https://www.dropbox.com/account/connected_apps',
    'Sign in with your Dropbox account to list folders, search files, upload/download, and generate share links.',
    [
      'Click Connect on the Dropbox card in FlowPilot.',
      'Sign in to your Dropbox account if prompted.',
      'Review the file & sharing permissions and click Allow.',
      'Once redirected back to FlowPilot, your Dropbox connection is ready for workflows.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Dropbox Sign-In', 'Click Allow'],
      tokenPreview: '1-Click Dropbox Sign-In',
      uiMock: {
        addressBar: 'dropbox.com/oauth2/authorize',
        tabs: ['Sign in', 'App Permissions', 'Allow'],
        activeTab: 'App Permissions',
        primaryButton: 'Allow',
        highlights: [
          { area: 'Permissions', action: 'Click Allow so FlowPilot can list, upload, and share files' },
        ],
      },
    }
  ),
  zoho_books: guide(
    'Zoho Books Profile',
    'https://books.zoho.in/',
    'Sign in with your Zoho Books account to manage organizations, customers, expenses, and invoices.',
    [
      'Click Connect on the Zoho Books card in FlowPilot.',
      'Sign in with your Zoho Books account and pick the Zoho organization you want to connect.',
      'Click Accept to authorize Zoho Books access.',
      'Tip: Keep invoice creation approvals enabled if you want human review before creating new invoices.',
    ],
    {
      navigationPath: ['FlowPilot', 'Click Connect', 'Zoho Sign-In', 'Select Org & Accept'],
      tokenPreview: '1-Click Zoho Books Sign-In',
      uiMock: {
        addressBar: 'accounts.zoho.in/oauth/v2/auth',
        tabs: ['Sign in', 'Select Organization', 'Accept'],
        activeTab: 'Select Organization',
        primaryButton: 'Accept',
        highlights: [
          { area: 'Organization', action: 'Choose your Zoho Books company if you manage multiple orgs' },
        ],
      },
    }
  ),

  // =========================================================================
  // TOKEN / API KEY / BUILT-IN CONNECTORS (END-USER SELF-SERVICE STEPS)
  // =========================================================================
  notion: guide(
    'Notion Connections Page',
    'https://www.notion.so/profile/integrations',
    'Connect your Notion workspace by pasting a personal Notion integration token and sharing target pages with it.',
    [
      'Open your Notion Developer tools page (notion.so/profile/integrations) — or inside Notion go to Settings -> Connections -> Develop or manage integrations.',
      'Click the Developer connections tab -> click "+ New connection" (blue button) -> give it a name like "FlowPilot", select your workspace, choose Type = Internal, and Save.',
      'Open your new connection -> click the Configuration tab -> click Show under Internal Integration Secret and copy the ntn_... token.',
      'Return to FlowPilot, click Connect on Notion, paste the ntn_... token into Internal Integration Secret, and click Verify & Save.',
      'Final important step in Notion: open every Notion page or database you want automated -> click "..." (top-right corner) -> Connections -> select "FlowPilot" so your workflows can see that page.',
    ],
    {
      navigationPath: ['Notion Settings', 'Connections', '+ New connection (Internal)', 'Copy ntn_... Secret', 'Share pages via "..." menu'],
      tokenPreview: 'ntn_••••••••••••••••••••••••••••',
      uiMock: {
        addressBar: 'notion.so/profile/integrations',
        tabs: ['Get started', 'Workers', 'Developer connections', 'Personal access tokens'],
        activeTab: 'Developer connections',
        primaryButton: '+ New connection',
        highlights: [
          { area: '1. Create & Copy Token', action: '+ New connection -> Internal -> Configuration -> copy ntn_... secret' },
          { area: '2. Grant Page Access (in Notion)', action: 'Open your page -> "..." (top-right) -> Connections -> add FlowPilot' },
        ],
      },
    }
  ),
  discord: guide(
    'Discord Developer Portal',
    'https://discord.com/developers/applications',
    'Connect your own Discord bot token to post workflow notifications and updates to your Discord server channels.',
    [
      'Open discord.com/developers/applications -> click New Application -> enter a name like "FlowPilot" and click Create.',
      'In the left sidebar, click Bot -> click Reset Token -> Copy the Bot Token.',
      'To add the bot to your server: open OAuth2 -> URL Generator -> check "bot" -> check "Send Messages" & "View Channels" -> open the generated link and select your Discord server.',
      'In FlowPilot, click Connect on Discord, paste your Bot Token, and click Verify & Save.',
    ],
    {
      navigationPath: ['Discord Portal', 'New Application', 'Bot -> Reset Token', 'OAuth2 -> Invite Bot to Server', 'Paste in FlowPilot'],
      tokenPreview: 'MTI••••••••••••••••••••••••••••',
      uiMock: {
        addressBar: 'discord.com/developers/applications',
        tabs: ['General Info', 'OAuth2', 'Bot'],
        activeTab: 'Bot',
        primaryButton: 'Reset Token',
        highlights: [
          { area: 'Bot tab -> Token', action: 'Click Reset Token and copy the bot token into FlowPilot Connect' },
          { area: 'OAuth2 -> URL Generator', action: 'Check bot + Send Messages and open the URL to invite the bot to your server' },
        ],
      },
    }
  ),
  webhooks: guide(
    'FlowPilot Visual Editor',
    'https://en.wikipedia.org/wiki/Webhook',
    'Built-in webhooks work immediately inside any workflow — no account connection is needed.',
    [
      'Open Create Workflow (or any workflow in the Visual Editor).',
      'Drag Webhook Trigger (trigger.webhook) to receive external events, or HTTP Request (http.request) to call external webhook URLs.',
      'Optionally add an HMAC secret in the Webhook Trigger inspector to verify X-FlowPilot-Signature headers, then Activate your workflow.',
    ],
    {
      navigationPath: ['Create Workflow', 'Add Webhook Trigger or HTTP Request', 'Activate Workflow'],
      tokenPreview: 'Built-in (No External Key Needed)',
      uiMock: {
        addressBar: 'FlowPilot -> Visual Editor',
        tabs: ['Add Node', 'Canvas', 'Inspector'],
        activeTab: 'Inspector',
        primaryButton: 'Save & Activate',
        highlights: [
          { area: 'trigger.webhook', action: 'Receives JSON POST webhooks; optionally set an HMAC secret' },
        ],
      },
    }
  ),
  telegram: guide(
    'Telegram @BotFather',
    'https://t.me/BotFather',
    'Create a free Telegram bot with @BotFather in 30 seconds and paste its token into FlowPilot.',
    [
      'Open Telegram on your phone or desktop and search for @BotFather (the official verified bot with a blue checkmark).',
      'Press Start, type /newbot, and send it.',
      'Follow the prompts: send a name (e.g. My Alerts Bot) and then a username ending in "bot" (e.g. my_alerts_123_bot).',
      '@BotFather will reply with "Use this token to access the HTTP API:" — copy that token, click Connect on Telegram in FlowPilot, and paste it.',
      'Open your new bot in Telegram and tap Start (or add it to a group/channel as Admin) so it can send you messages.',
    ],
    {
      navigationPath: ['Open Telegram', 'Search @BotFather', 'Send /newbot', 'Copy HTTP API Token', 'Tap Start on your bot'],
      tokenPreview: '7412345678:AAH••••••••••••••••••••',
      uiMock: {
        addressBar: 't.me/BotFather (Telegram)',
        tabs: ['Chat', '/newbot', '/mybots'],
        activeTab: '/newbot',
        primaryButton: 'Send /newbot',
        highlights: [
          { area: 'BotFather message', action: 'Copy the token line under "Use this token to access the HTTP API:"' },
          { area: 'Before running workflows', action: 'Open t.me/<your_bot> and tap Start (bots cannot message first until you do)' },
        ],
      },
    }
  ),
  todoist: guide(
    'Todoist Developer Settings',
    'https://app.todoist.com/app/settings/integrations/developer',
    'Connect your Todoist account by copying your personal API token from Todoist Settings.',
    [
      'Open Todoist in your browser and go to Settings (top-left menu) -> Integrations.',
      'Click the Developer tab at the top of the Integrations settings panel.',
      'Scroll down to "API token" and click Copy to clipboard.',
      'Return to FlowPilot, click Connect on Todoist, paste your API token, and click Verify & Save.',
    ],
    {
      navigationPath: ['Todoist', 'Settings', 'Integrations', 'Developer tab', 'Copy API token'],
      tokenPreview: '0123456789abcdef0123456789abcdef••••••••',
      uiMock: {
        addressBar: 'app.todoist.com/app/settings/integrations/developer',
        tabs: ['Integrations', 'Developer'],
        activeTab: 'Developer',
        primaryButton: 'Copy to clipboard',
        highlights: [
          { area: 'Bottom of Developer tab', action: 'Click Copy to clipboard under API token and paste into FlowPilot' },
        ],
      },
    }
  ),
  asana: guide(
    'Asana Developer Console',
    'https://app.asana.com/0/my-apps',
    'Connect your Asana workspaces and tasks using your Personal Access Token.',
    [
      'Sign in to Asana and open app.asana.com/0/my-apps.',
      'Under Personal access tokens, click + Create new token.',
      'Type a token name like "FlowPilot", accept the API terms, and click Create token.',
      'Copy the token immediately, click Connect on Asana in FlowPilot, paste it, and click Verify & Save.',
    ],
    {
      navigationPath: ['Asana', 'app.asana.com/0/my-apps', 'Personal access tokens', '+ Create new token'],
      tokenPreview: '2/120••••••••••••••••••••••••',
      uiMock: {
        addressBar: 'app.asana.com/0/my-apps',
        tabs: ['My apps', 'Personal access tokens'],
        activeTab: 'Personal access tokens',
        primaryButton: '+ Create new token',
        highlights: [
          { area: 'Copy immediately', action: 'Asana only shows your new token once — paste it in FlowPilot Connect' },
        ],
      },
    }
  ),
  gitlab: guide(
    'GitLab Access Tokens',
    'https://gitlab.com/-/user_settings/personal_access_tokens',
    'Connect your GitLab account (GitLab.com or self-hosted) using a Personal Access Token.',
    [
      'Sign in to GitLab -> click your Profile Avatar -> Preferences (or Edit profile) -> Access tokens.',
      'Click Add new token, name it "FlowPilot", check the "api" scope (or read_api + write_repository), and click Create personal access token.',
      'Copy the glpat-... token from the green box at the top of the screen.',
      'In FlowPilot, click Connect on GitLab, keep https://gitlab.com (or enter your self-hosted URL), paste the token, and save.',
    ],
    {
      navigationPath: ['GitLab', 'Avatar -> Preferences', 'Access tokens', 'Add new token (api scope)'],
      tokenPreview: 'glpat-••••••••••••••••••••',
      uiMock: {
        addressBar: 'gitlab.com/-/user_settings/personal_access_tokens',
        tabs: ['Profile', 'Access tokens', 'SSH Keys'],
        activeTab: 'Access tokens',
        primaryButton: 'Add new token',
        highlights: [
          { area: 'Scopes checkbox', action: 'Check "api" so FlowPilot can read issues/MRs and trigger pipelines' },
        ],
      },
    }
  ),
  bitbucket: guide(
    'Bitbucket Access Tokens',
    'https://bitbucket.org/account/settings/',
    'Connect your Bitbucket repositories and pipelines using a Bitbucket Access Token.',
    [
      'Sign in to Bitbucket Cloud -> open the Workspace or Repository you want to automate -> click Settings.',
      'Under Security in the left menu, click Access tokens -> Create Access Token.',
      'Name it "FlowPilot", check Repositories (Read/Write), Pull requests (Read/Write), and Pipelines, then copy the ATCTT... token.',
      'Click Connect on Bitbucket in FlowPilot, paste the token, and verify.',
    ],
    {
      navigationPath: ['Bitbucket', 'Workspace / Repo Settings', 'Security -> Access tokens', 'Create Access Token'],
      tokenPreview: 'ATCTT3xFf••••••••••••••••••••',
      uiMock: {
        addressBar: 'bitbucket.org/<workspace>/workspace/settings/access-tokens',
        tabs: ['General', 'Access tokens', 'Webhooks'],
        activeTab: 'Access tokens',
        primaryButton: 'Create Access Token',
        highlights: [
          { area: 'Token scopes', action: 'Grant Repositories, Pull requests, and Pipelines permissions' },
        ],
      },
    }
  ),
  azure_devops: guide(
    'Azure DevOps Tokens',
    'https://dev.azure.com/',
    'Connect your Azure DevOps organization to manage work items, repos, and pipelines using a PAT.',
    [
      'Log in to dev.azure.com and note your organization name from the URL (dev.azure.com/<YOUR_ORG>).',
      'Click the User Settings icon (person + gear in the top-right) -> Personal access tokens -> + New Token.',
      'Select Work Items (Read & Write), Code (Read), and Build (Read & Execute) -> click Create and copy the PAT.',
      'In FlowPilot, click Connect on Azure DevOps, enter <YOUR_ORG> (slug only, not full URL) and paste the PAT.',
    ],
    {
      navigationPath: ['dev.azure.com/<org>', 'User Settings (top-right)', 'Personal access tokens', '+ New Token'],
      tokenPreview: 'Organization slug + PAT token',
      uiMock: {
        addressBar: 'dev.azure.com/<your-org>/_usersSettings/tokens',
        tabs: ['Personal access tokens', 'SSH public keys'],
        activeTab: 'Personal access tokens',
        primaryButton: '+ New Token',
        highlights: [
          { area: 'Organization field in FlowPilot', action: 'Type just your org name (e.g. my-team), not https://dev.azure.com/...' },
        ],
      },
    }
  ),
  jenkins: guide(
    'Jenkins Security Settings',
    'https://www.jenkins.io/doc/book/using/remote-access-api/',
    'Connect your Jenkins controller with its public HTTPS URL, your Jenkins username, and an API Token.',
    [
      'Sign in to your Jenkins web dashboard and click your Username in the top-right corner.',
      'Click Security (or Configure) in the left menu and scroll down to API Token.',
      'Click Add new Token -> type "FlowPilot" -> click Generate -> copy the hex API token.',
      'In FlowPilot, click Connect on Jenkins and enter your public HTTPS Jenkins URL, username, and API token.',
    ],
    {
      navigationPath: ['Jenkins Dashboard', 'Your Username (top-right)', 'Security -> API Token', 'Generate'],
      tokenPreview: 'https://jenkins.yourdomain.com + username + token',
      uiMock: {
        addressBar: 'jenkins.yourdomain.com/me/security',
        tabs: ['Status', 'Builds', 'Security', 'Credentials'],
        activeTab: 'Security',
        primaryButton: 'Add new Token -> Generate',
        highlights: [
          { area: 'Reachability note', action: 'Must be an HTTPS public URL (localhost / private LAN URLs are blocked)' },
        ],
      },
    }
  ),
  vercel: guide(
    'Vercel Account Tokens',
    'https://vercel.com/account/tokens',
    'Connect your Vercel account to inspect projects, check deployments, and trigger builds.',
    [
      'Open vercel.com and click your Profile Avatar (top-right) -> Account Settings -> Tokens (or go to vercel.com/account/tokens).',
      'In Create Token: enter "FlowPilot" as Token Name, choose Scope (Full Account or your Team), pick an expiration, and click Create.',
      'Copy the generated token and paste it into FlowPilot Connect (only add Team ID if the token is scoped to a Team).',
    ],
    {
      navigationPath: ['Vercel Dashboard', 'Avatar -> Account Settings', 'Tokens', 'Create'],
      tokenPreview: 'vcel_••••••••••••••••••••',
      uiMock: {
        addressBar: 'vercel.com/account/tokens',
        tabs: ['General', 'Authentication', 'Tokens'],
        activeTab: 'Tokens',
        primaryButton: 'Create',
        highlights: [
          { area: 'Team ID (optional)', action: 'Leave blank for Personal Hobby accounts; copy from Team Settings for Teams' },
        ],
      },
    }
  ),
  netlify: guide(
    'Netlify Applications',
    'https://app.netlify.com/user/applications#personal-access-tokens',
    'Connect your Netlify sites and deploys using a Personal Access Token.',
    [
      'Log in to app.netlify.com -> click your User Avatar (top-right) -> User settings.',
      'Click Applications in the left sidebar and scroll to Personal access tokens.',
      'Click New access token -> enter "FlowPilot" -> click Generate token -> copy the nfp_... token.',
      'Return to FlowPilot, click Connect on Netlify, paste the token, and verify.',
    ],
    {
      navigationPath: ['Netlify', 'User settings', 'Applications', 'New access token'],
      tokenPreview: 'nfp_••••••••••••••••••••••••',
      uiMock: {
        addressBar: 'app.netlify.com/user/applications',
        tabs: ['Profile', 'Applications', 'Notifications'],
        activeTab: 'Applications',
        primaryButton: 'New access token',
        highlights: [
          { area: 'Personal access tokens', action: 'Generate and copy the nfp_... token right away' },
        ],
      },
    }
  ),
  docker_hub: guide(
    'Docker Hub Security',
    'https://hub.docker.com/settings/security',
    'Connect your Docker Hub account to inspect repositories and image tags using a Personal Access Token.',
    [
      'Log in at hub.docker.com -> click your Avatar (top-right) -> Account Settings -> Personal access tokens.',
      'Click Generate new token -> enter "FlowPilot" -> pick Read-only (or Read & Write) permissions -> Generate.',
      'Copy the dckr_pat_... token shown on screen.',
      'Click Connect on Docker Hub in FlowPilot and enter your Docker Hub username (handle, not email) + token.',
    ],
    {
      navigationPath: ['hub.docker.com', 'Account Settings', 'Personal access tokens', 'Generate new token'],
      tokenPreview: 'username + dckr_pat_••••••••••••••••••••',
      uiMock: {
        addressBar: 'app.docker.com/settings/personal-access-tokens',
        tabs: ['Account info', 'Personal access tokens', 'Security'],
        activeTab: 'Personal access tokens',
        primaryButton: 'Generate new token',
        highlights: [
          { area: 'Docker Hub Username', action: 'Enter your short Docker ID handle (not your email address)' },
        ],
      },
    }
  ),
  hubspot: guide(
    'HubSpot Private Apps',
    'https://app.hubspot.com/',
    'Connect your HubSpot CRM workspace in 1 minute using a HubSpot Private App access token.',
    [
      'Log in to HubSpot -> click the Settings gear icon in the top-right navigation bar.',
      'In the left sidebar, go to Integrations -> Private Apps -> click Create a private app.',
      'Open the Scopes tab -> enable crm.objects.contacts, crm.objects.companies, and crm.objects.deals (read & write).',
      'Click Create app (top-right) -> click Show token -> copy the pat-... token and paste it in FlowPilot Connect.',
    ],
    {
      navigationPath: ['HubSpot', 'Settings (gear icon)', 'Integrations -> Private Apps', 'Scopes -> Create -> Show token'],
      tokenPreview: 'pat-na1-••••••••••••••••••••',
      uiMock: {
        addressBar: 'app.hubspot.com/private-apps',
        tabs: ['Basic Info', 'Scopes', 'Auth'],
        activeTab: 'Scopes',
        primaryButton: 'Create app',
        highlights: [
          { area: 'Scopes tab', action: 'Check contacts, companies & deals read/write' },
          { area: 'After creating', action: 'Click Show token -> Copy pat-... into FlowPilot Connect' },
        ],
      },
    }
  ),
  freshsales: guide(
    'Freshsales API Settings',
    'https://crm.freshworks.com/',
    'Connect your Freshsales CRM account using your Freshsales domain and personal API Key.',
    [
      'Sign in to your Freshsales CRM -> click your Profile Icon (top-right) -> Personal Settings.',
      'Click the API Settings tab at the top (complete the check if prompted) to reveal Your API Key.',
      'Copy Your API Key and note your Freshsales hostname from your browser bar (e.g. mycompany.myfreshworks.com).',
      'Click Connect on Freshsales in FlowPilot, paste Domain + API Key, and verify.',
    ],
    {
      navigationPath: ['Freshsales', 'Profile -> Personal Settings', 'API Settings tab', 'Copy API Key'],
      tokenPreview: 'mycompany.myfreshworks.com + API Key',
      uiMock: {
        addressBar: 'mycompany.myfreshworks.com/crm/sales/personal-settings/api-settings',
        tabs: ['Profile', 'Email Settings', 'API Settings'],
        activeTab: 'API Settings',
        primaryButton: 'Copy Your API Key',
        highlights: [
          { area: 'Domain box in FlowPilot', action: 'Paste hostname only (e.g. mycompany.myfreshworks.com) without https://' },
        ],
      },
    }
  ),
  box: guide(
    'Box Developer Console',
    'https://app.box.com/developers/console',
    'Connect your Box account quickly using a 60-minute Developer Token (or OAuth if enabled on your workspace).',
    [
      'Sign in at app.box.com/developers/console -> click Create Platform App -> Custom App -> User Authentication (OAuth 2.0).',
      'Open your new app -> go to the Configuration tab.',
      'Scroll to Developer Token -> click Generate Developer Token and copy it.',
      'Return to FlowPilot, click Connect on Box, and paste the Developer Token (note: Box Developer Tokens expire after 60 minutes).',
    ],
    {
      navigationPath: ['app.box.com/developers/console', 'Custom App', 'Configuration', 'Generate Developer Token'],
      tokenPreview: 'Box Developer Token (valid 60 mins)',
      uiMock: {
        addressBar: 'app.box.com/developers/console',
        tabs: ['Configuration', 'Webhooks', 'Authorization'],
        activeTab: 'Configuration',
        primaryButton: 'Generate Developer Token',
        highlights: [
          { area: '60-minute expiry', action: 'Developer Tokens work immediately for testing and expire in 60 mins' },
        ],
      },
    }
  ),
  miro: guide(
    'Miro Your Apps',
    'https://miro.com/app/settings/user-profile/apps',
    'Connect your Miro team boards in a few clicks using a Miro Access Token.',
    [
      'Open Miro -> Profile Settings -> Your apps (miro.com/app/settings/user-profile/apps) -> click + Create new app.',
      'Under Permissions, check boards:read and boards:write.',
      'Scroll to the bottom and click "Install app and get OAuth token" -> select your Miro team -> click Add.',
      'Copy the generated Access Token and paste it into FlowPilot Connect.',
    ],
    {
      navigationPath: ['Miro Settings', 'Your apps', '+ Create new app', 'Permissions', 'Install app & get OAuth token'],
      tokenPreview: 'eyJtaXJvLm9yaWdpbiI6... (Access Token)',
      uiMock: {
        addressBar: 'miro.com/app/settings/user-profile/apps',
        tabs: ['App Credentials', 'Permissions', 'Install App'],
        activeTab: 'Permissions',
        primaryButton: 'Install app and get OAuth token',
        highlights: [
          { area: 'Permissions', action: 'Check boards:read and boards:write before clicking Install app' },
        ],
      },
    }
  ),
  supabase: guide(
    'Supabase Dashboard',
    'https://supabase.com/dashboard',
    'Connect your Supabase project by copying your Project URL and API Key from Project Settings.',
    [
      'Open supabase.com/dashboard and click on your project.',
      'In the left sidebar, click Project Settings (gear icon at bottom) -> Data API and copy your Project URL (https://xxxx.supabase.co).',
      'Click API Keys in the left sidebar -> copy your anon public key (or service_role / secret key if workflows need to bypass RLS).',
      'Click Connect on Supabase in FlowPilot, paste the Project URL + API Key, and verify.',
    ],
    {
      navigationPath: ['Supabase Project', 'Project Settings (gear)', 'Data API (URL)', 'API Keys (Key)'],
      tokenPreview: 'https://xxxx.supabase.co + API Key',
      uiMock: {
        addressBar: 'supabase.com/dashboard/project/_/settings/api-keys',
        tabs: ['General', 'Data API', 'API Keys'],
        activeTab: 'API Keys',
        primaryButton: 'Copy Project URL & API Key',
        highlights: [
          { area: 'Data API', action: 'Copy Project URL starting with https://' },
          { area: 'API Keys', action: 'Paste anon key (RLS-safe) or secret key into FlowPilot Connect' },
        ],
      },
    }
  ),
  postgresql: guide(
    'PostgreSQL Connection Guide',
    'https://www.postgresql.org/docs/current/libpq-connect.html#LIBPQ-CONNSTRING',
    'Connect any cloud PostgreSQL database (Neon, Supabase, Render, RDS) using its TLS Connection URI.',
    [
      'Open your Postgres host dashboard (e.g. Neon -> Connect; Render -> External Database URL; Supabase -> Connect -> Pooler).',
      'Copy the URI starting with postgresql:// (ensure ?sslmode=require is present).',
      'Click Connect on PostgreSQL in FlowPilot and paste the Connection URI (FlowPilot defaults databases to Read-Only until an admin enables writes).',
      'Note: Use a public cloud hostname — localhost / 127.0.0.1 / private LAN IPs are blocked for security.',
    ],
    {
      navigationPath: ['Your Postgres Host (Neon/Render)', 'Connect / Connection String', 'Copy postgresql://... URI'],
      tokenPreview: 'postgresql://<user>:<password>@<host>.aws.neon.tech/db?sslmode=require',
      uiMock: {
        addressBar: 'console.neon.tech / dashboard.render.com',
        tabs: ['Dashboard', 'Connection Details', 'Roles'],
        activeTab: 'Connection Details',
        primaryButton: 'Copy Connection URI',
        highlights: [
          { area: 'Read-Only Safe Default', action: 'Connects as Read-Only; use Manage -> Permissions to allow INSERT/UPDATE' },
        ],
      },
    }
  ),
  mysql: guide(
    'MySQL / TiDB Cloud',
    'https://docs.pingcap.com/tidbcloud/connect-to-tidb-cluster/',
    'Connect your MySQL 8 or TiDB Cloud cluster using its TLS connection URI.',
    [
      'Open your database dashboard (e.g. TiDB Cloud -> Clusters -> select cluster -> click Connect in top-right).',
      'Switch to Connection String / General format and copy your mysql://USER:PASSWORD@HOST:PORT/DB URI.',
      'Click Connect on MySQL / TiDB in FlowPilot, paste the URI, and click Verify & Save.',
    ],
    {
      navigationPath: ['TiDB Cloud / MySQL Host', 'Your Cluster', 'Connect button', 'Copy mysql://... URI'],
      tokenPreview: 'mysql://<user>:<password>@<host>.tidbcloud.com:4000/mydb',
      uiMock: {
        addressBar: 'tidbcloud.com -> Clusters -> Connect',
        tabs: ['Connect With', 'Parameters', 'CA Cert'],
        activeTab: 'Connect With',
        primaryButton: 'Copy Connection URI',
        highlights: [
          { area: 'Public Host + Password', action: 'Make sure you replace any password placeholder before pasting' },
        ],
      },
    }
  ),
  firebase: guide(
    'Firebase Console',
    'https://console.firebase.google.com/',
    'Connect your Cloud Firestore database using a Service Account JSON key from Firebase Project Settings.',
    [
      'Open console.firebase.google.com and select your Firebase project.',
      'Click the Gear icon (top-left next to Project Overview) -> Project settings -> click the Service accounts tab.',
      'Click Generate new private key -> Confirm to download the .json file to your computer.',
      'Open the downloaded .json file in any text editor, copy ALL the JSON text inside, and paste it + your Project ID into FlowPilot Connect.',
    ],
    {
      navigationPath: ['Firebase Console', 'Gear -> Project settings', 'Service accounts', 'Generate new private key'],
      tokenPreview: 'Project ID + {"type":"service_account",...}',
      uiMock: {
        addressBar: 'console.firebase.google.com -> Project settings',
        tabs: ['General', 'Cloud Messaging', 'Service accounts'],
        activeTab: 'Service accounts',
        primaryButton: 'Generate new private key',
        highlights: [
          { area: 'Paste full JSON file', action: 'Open the downloaded .json file, Select All -> Copy -> Paste into Service Account JSON' },
        ],
      },
    }
  ),
  mongodb_atlas: guide(
    'MongoDB Atlas',
    'https://cloud.mongodb.com/',
    'Connect your MongoDB Atlas cluster using its mongodb+srv:// connection string.',
    [
      'Open cloud.mongodb.com -> Security -> Database Access -> make sure you have a database username & password.',
      'Open Security -> Network Access -> click + Add IP Address -> Allow Access From Anywhere (0.0.0.0/0) so cloud workflows can connect.',
      'Open Database -> click Connect on your cluster -> Drivers -> copy the mongodb+srv://... string and replace <db_password> with your password.',
      'Click Connect on MongoDB Atlas in FlowPilot and paste the URI + Database Name.',
    ],
    {
      navigationPath: ['MongoDB Atlas', 'Network Access (0.0.0.0/0)', 'Cluster -> Connect -> Drivers', 'Copy mongodb+srv://'],
      tokenPreview: 'mongodb+srv://<user>:<password>@<cluster>.mongodb.net/mydb',
      uiMock: {
        addressBar: 'cloud.mongodb.com',
        tabs: ['Database', 'Database Access', 'Network Access'],
        activeTab: 'Database',
        primaryButton: 'Connect -> Drivers',
        highlights: [
          { area: 'Important: Network Access', action: 'Must allow 0.0.0.0/0 or connections will time out' },
          { area: 'Password placeholder', action: 'Replace <db_password> with your real DB password before saving' },
        ],
      },
    }
  ),
  redis: guide(
    'Upstash / Redis Cloud',
    'https://app.redislabs.com/',
    'Connect your managed Redis instance (Upstash, Redis Cloud) using its TLS rediss:// URL.',
    [
      'Open console.upstash.com or app.redislabs.com and open your Redis database.',
      'Under Details / Connect, copy your Redis URL (starting with rediss://default:PASSWORD@HOST:PORT).',
      'Click Connect on Redis in FlowPilot and paste the URL (public TLS URL required; localhost is blocked).',
    ],
    {
      navigationPath: ['Upstash / Redis Cloud', 'Open Database', 'Details -> Copy Redis URL'],
      tokenPreview: 'rediss://default:••••••••@host.upstash.io:6379',
      uiMock: {
        addressBar: 'console.upstash.com / app.redislabs.com',
        tabs: ['Details', 'Data Browser', 'CLI'],
        activeTab: 'Details',
        primaryButton: 'Copy Redis URL',
        highlights: [
          { area: 'Use rediss:// for TLS', action: 'Copy the full rediss://... connection string with password' },
        ],
      },
    }
  ),
  google_bigquery: guide(
    'Google Cloud Service Accounts',
    'https://console.cloud.google.com/iam-admin/serviceaccounts',
    'Connect your Google Cloud BigQuery project using a Service Account JSON key.',
    [
      'Open Google Cloud Console -> IAM & Admin -> Service Accounts -> click + Create Service Account.',
      'Grant roles: "BigQuery Data Viewer" and "BigQuery Job User" (add "BigQuery Data Editor" if you want to insert rows).',
      'Click your new Service Account -> Keys tab -> Add key -> Create new key -> JSON -> Create to download the key file.',
      'Open that .json file, copy all text inside, and paste it + your GCP Project ID into FlowPilot Connect.',
    ],
    {
      navigationPath: ['Google Cloud', 'IAM & Admin -> Service Accounts', 'Keys tab', 'Add key -> JSON'],
      tokenPreview: 'GCP Project ID + {"type":"service_account",...}',
      uiMock: {
        addressBar: 'console.cloud.google.com/iam-admin/serviceaccounts',
        tabs: ['Details', 'Permissions', 'Keys'],
        activeTab: 'Keys',
        primaryButton: 'Add key -> JSON',
        highlights: [
          { area: 'Roles needed', action: 'BigQuery Data Viewer + BigQuery Job User' },
        ],
      },
    }
  ),
  tally: guide(
    'Tally API Keys',
    'https://tally.so/settings/api-keys',
    'Connect your Tally forms account using your Tally API Key (tly-...).',
    [
      'Log in to tally.so -> click Account / Settings -> API keys (tally.so/settings/api-keys).',
      'Click Create API key, name it "FlowPilot", and copy the tly-... token shown.',
      'Click Connect on Tally in FlowPilot, paste the tly-... key (Webhook Signing Secret is optional), and click Verify & Save.',
    ],
    {
      navigationPath: ['tally.so', 'Settings', 'API keys', 'Create API key'],
      tokenPreview: 'tly-••••••••••••••••••••••••••••',
      uiMock: {
        addressBar: 'tally.so/settings/api-keys',
        tabs: ['Workspace', 'Domains', 'API keys'],
        activeTab: 'API keys',
        primaryButton: 'Create API key',
        highlights: [
          { area: 'Copy tly-... key', action: 'Paste directly into Tally API Key in FlowPilot Connect' },
        ],
      },
    }
  ),
  google_gemini: guide(
    'Google AI Studio',
    'https://aistudio.google.com/app/apikey',
    'Connect your own Google Gemini API key from Google AI Studio to use your personal quota in AI nodes.',
    [
      'Open aistudio.google.com/app/apikey and sign in with your Google account.',
      'Click Create API key -> select or create a Google Cloud project -> click Create API key.',
      'Copy the AIzaSy... key, click Connect on Google Gemini in FlowPilot, paste it, and verify.',
    ],
    {
      navigationPath: ['aistudio.google.com', 'Get API key', '+ Create API key', 'Copy AIzaSy...'],
      tokenPreview: 'AIzaSy••••••••••••••••••••••••••••',
      uiMock: {
        addressBar: 'aistudio.google.com/app/apikey',
        tabs: ['Studio', 'Dashboard', 'API keys'],
        activeTab: 'API keys',
        primaryButton: '+ Create API key',
        highlights: [
          { area: 'Copy Key', action: 'Click the Copy button next to your AIzaSy... key' },
        ],
      },
    }
  ),
  groq: guide(
    'GroqCloud Console',
    'https://console.groq.com/keys',
    'Connect your own Groq API key (gsk_...) to run fast open-weight LLM steps using your personal Groq quota.',
    [
      'Open console.groq.com/keys and sign in.',
      'Click Create API Key (top-right), name it "FlowPilot", and click Submit.',
      'Copy the gsk_... key right away (it is shown only once), click Connect on Groq in FlowPilot, and paste it.',
    ],
    {
      navigationPath: ['console.groq.com', 'API Keys', 'Create API Key', 'Copy gsk_...'],
      tokenPreview: 'gsk_••••••••••••••••••••••••••••',
      uiMock: {
        addressBar: 'console.groq.com/keys',
        tabs: ['Playground', 'API Keys', 'Docs', 'Limits'],
        activeTab: 'API Keys',
        primaryButton: 'Create API Key',
        highlights: [
          { area: 'One-time secret', action: 'Copy the gsk_... string before closing the Groq popup' },
        ],
      },
    }
  ),
};

export function getProviderSetupGuide(provider) {
  return PROVIDER_SETUP_GUIDES[provider] || null;
}
