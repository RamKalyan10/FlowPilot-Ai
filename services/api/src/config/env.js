import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS || 86400),
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:4000',
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  },
  tidb: {
    dialect: process.env.TIDB_DIALECT || (Number(process.env.TIDB_PORT) === 5432 ? 'postgres' : 'mysql'),
    host: process.env.TIDB_HOST || '127.0.0.1',
    port: Number(process.env.TIDB_PORT || 4000),
    user: process.env.TIDB_USER || 'root',
    password: process.env.TIDB_PASSWORD || '',
    database: process.env.TIDB_DATABASE || 'flowpilot',
    ssl: process.env.TIDB_SSL === 'true',
  },
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    database: process.env.MONGODB_DATABASE || 'flowpilot',
  },
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  encryption: {
    key: process.env.CREDENTIAL_ENCRYPTION_KEY || '',
    keyVersion: process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION || 'v1',
  },
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  browserWorkerUrl: process.env.BROWSER_WORKER_URL || 'http://localhost:4100',
  internalServiceToken: process.env.INTERNAL_SERVICE_TOKEN || '',
  oauth: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:4000/api/v1/integrations/google/callback',
    },
    github: {
      clientId: process.env.GITHUB_CLIENT_ID || '',
      clientSecret: process.env.GITHUB_CLIENT_SECRET || '',
      webhookSecret: process.env.GITHUB_WEBHOOK_SECRET || '',
    },
    slack: {
      clientId: process.env.SLACK_CLIENT_ID || '',
      clientSecret: process.env.SLACK_CLIENT_SECRET || '',
      signingSecret: process.env.SLACK_SIGNING_SECRET || '',
    },
    discord: {
      clientId: process.env.DISCORD_CLIENT_ID || '',
      clientSecret: process.env.DISCORD_CLIENT_SECRET || '',
      botToken: process.env.DISCORD_BOT_TOKEN || '',
      publicKey: process.env.DISCORD_PUBLIC_KEY || '',
    },
    notion: {
      clientId: process.env.NOTION_CLIENT_ID || '',
      clientSecret: process.env.NOTION_CLIENT_SECRET || '',
      redirectUri: process.env.NOTION_REDIRECT_URI || 'http://localhost:4000/api/v1/integrations/notion/callback',
      apiToken: process.env.NOTION_API_TOKEN || '',
    },
    microsoft: {
      clientId: process.env.MICROSOFT_CLIENT_ID || '',
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET || '',
      tenantId: process.env.MICROSOFT_TENANT_ID || 'common',
    },
    zoom: {
      clientId: process.env.ZOOM_CLIENT_ID || '',
      clientSecret: process.env.ZOOM_CLIENT_SECRET || '',
    },
    todoist: {
      clientId: process.env.TODOIST_CLIENT_ID || '',
      clientSecret: process.env.TODOIST_CLIENT_SECRET || '',
    },
    asana: {
      clientId: process.env.ASANA_CLIENT_ID || '',
      clientSecret: process.env.ASANA_CLIENT_SECRET || '',
    },
    gitlab: {
      clientId: process.env.GITLAB_CLIENT_ID || '',
      clientSecret: process.env.GITLAB_CLIENT_SECRET || '',
      baseUrl: process.env.GITLAB_BASE_URL || 'https://gitlab.com',
    },
    bitbucket: {
      clientId: process.env.BITBUCKET_CLIENT_ID || '',
      clientSecret: process.env.BITBUCKET_CLIENT_SECRET || '',
    },
    netlify: {
      clientId: process.env.NETLIFY_CLIENT_ID || '',
      clientSecret: process.env.NETLIFY_CLIENT_SECRET || '',
    },
    hubspot: {
      clientId: process.env.HUBSPOT_CLIENT_ID || '',
      clientSecret: process.env.HUBSPOT_CLIENT_SECRET || '',
    },
    zoho: {
      clientId: process.env.ZOHO_CLIENT_ID || '',
      clientSecret: process.env.ZOHO_CLIENT_SECRET || '',
      accountsUrl: process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.in',
      crmApiUrl: process.env.ZOHO_CRM_API_URL || 'https://www.zohoapis.in',
      booksApiUrl: process.env.ZOHO_BOOKS_API_URL || 'https://www.zohoapis.in/books/v3',
    },
    dropbox: {
      clientId: process.env.DROPBOX_CLIENT_ID || '',
      clientSecret: process.env.DROPBOX_CLIENT_SECRET || '',
    },
    box: {
      clientId: process.env.BOX_CLIENT_ID || '',
      clientSecret: process.env.BOX_CLIENT_SECRET || '',
    },
    miro: {
      clientId: process.env.MIRO_CLIENT_ID || '',
      clientSecret: process.env.MIRO_CLIENT_SECRET || '',
    },
  },
  aiProviders: {
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    groqApiKey: process.env.GROQ_API_KEY || '',
  },
  copilot: {
    enabled: process.env.COPILOT_ENABLED !== 'false',
    maxMessageLength: Number(process.env.COPILOT_MAX_MESSAGE_LENGTH || 10000),
    maxToolCalls: Number(process.env.COPILOT_MAX_TOOL_CALLS || 8),
    maxAgentSteps: Number(process.env.COPILOT_MAX_AGENT_STEPS || 12),
    sessionRetentionDays: Number(process.env.COPILOT_SESSION_RETENTION_DAYS || 90),
    messageRetentionDays: Number(process.env.COPILOT_MESSAGE_RETENTION_DAYS || 90),
    streamingEnabled: process.env.COPILOT_STREAMING_ENABLED !== 'false',
    defaultLanguage: process.env.COPILOT_DEFAULT_LANGUAGE || 'en-IN',
    voiceEnabled: process.env.COPILOT_VOICE_ENABLED !== 'false',
  },
};
