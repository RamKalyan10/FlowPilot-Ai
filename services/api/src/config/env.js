import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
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
  },
};
