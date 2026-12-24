import { config } from '../config/env.js';

export const PROVIDER_CATALOG = [
  {
    provider: 'google',
    name: 'Google Workspace (Gmail, Sheets, Calendar, Drive)',
    description: 'Automate emails, spreadsheets, calendar events, and Drive files via Google OAuth 2.0.',
    authType: 'oauth2',
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/calendar.events',
      'https://www.googleapis.com/auth/drive.file',
    ],
    actions: [
      'gmail.list_messages',
      'gmail.read_message',
      'gmail.send_email',
      'gmail.create_draft',
      'sheets.read_values',
      'sheets.append_rows',
      'sheets.update_cells',
      'calendar.list_events',
      'calendar.create_event',
      'drive.list_files',
      'drive.upload_file',
    ],
    triggers: ['trigger.email_event'],
    isConfigured: () => Boolean(config.oauth.google.clientId && config.oauth.google.clientSecret),
    setupInstructions: 'Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI in environment variables.',
  },
  {
    provider: 'github',
    name: 'GitHub',
    description: 'Manage issues, pull requests, comments, and repository webhooks.',
    authType: 'oauth2',
    scopes: ['repo', 'read:user'],
    actions: [
      'github.list_repositories',
      'github.list_issues',
      'github.create_issue',
      'github.update_issue',
      'github.list_pull_requests',
      'github.create_comment',
    ],
    triggers: ['trigger.app_event'],
    isConfigured: () => Boolean(config.oauth.github.clientId && config.oauth.github.clientSecret),
    setupInstructions: 'Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and GITHUB_WEBHOOK_SECRET in environment variables.',
  },
  {
    provider: 'slack',
    name: 'Slack',
    description: 'Send channel messages, list channels, and receive Slack Events API triggers.',
    authType: 'oauth2',
    scopes: ['channels:read', 'chat:write'],
    actions: ['slack.send_message', 'slack.list_channels'],
    triggers: ['trigger.app_event'],
    isConfigured: () => Boolean(config.oauth.slack.clientId && config.oauth.slack.clientSecret),
    setupInstructions: 'Set SLACK_CLIENT_ID, SLACK_CLIENT_SECRET, and SLACK_SIGNING_SECRET in environment variables.',
  },
  {
    provider: 'notion',
    name: 'Notion',
    description: 'Search pages, query databases, and create Notion pages.',
    authType: 'oauth2',
    scopes: ['read_content', 'insert_content'],
    actions: ['notion.search_pages', 'notion.create_page', 'notion.query_database'],
    triggers: [],
    isConfigured: () => Boolean((config.oauth.notion.clientId && config.oauth.notion.clientSecret) || config.oauth.notion.apiToken),
    setupInstructions: 'Set NOTION_API_TOKEN (internal integration) or NOTION_CLIENT_ID + NOTION_CLIENT_SECRET in environment variables.',
  },
  {
    provider: 'discord',
    name: 'Discord',
    description: 'Send messages to Discord channels via bot token.',
    authType: 'bot_token',
    scopes: ['bot'],
    actions: ['discord.send_message'],
    triggers: ['trigger.app_event'],
    isConfigured: () => Boolean(config.oauth.discord.botToken || (config.oauth.discord.clientId && config.oauth.discord.clientSecret)),
    setupInstructions: 'Set DISCORD_BOT_TOKEN (or DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET) in environment variables.',
  },
  {
    provider: 'webhooks',
    name: 'Webhooks',
    description: 'Receive signed HTTP webhooks to trigger workflows.',
    authType: 'hmac_secret',
    scopes: ['webhook:receive'],
    actions: [],
    triggers: ['trigger.webhook'],
    isConfigured: () => true,
    setupInstructions: 'Generate a webhook endpoint per workflow.',
  },
];

export function getCatalogWithStatus() {
  return PROVIDER_CATALOG.map((p) => ({
    provider: p.provider,
    name: p.name,
    description: p.description,
    authType: p.authType,
    scopes: p.scopes,
    actions: p.actions,
    triggers: p.triggers,
    configured: p.isConfigured(),
    setupInstructions: p.setupInstructions,
  }));
}

export function getProviderSpec(provider) {
  return PROVIDER_CATALOG.find((p) => p.provider === provider) || null;
}
