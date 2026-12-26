import {
  PROVIDER_CATALOG,
  INTEGRATION_CATEGORIES,
  getProviderCatalogEntry,
  listProviderNodeTypes,
  getProviderAccessOptions,
  getProviderSetupGuide,
} from '@flowpilot/contracts';
import { config } from '../config/env.js';

function checkOAuthConfigured(provider) {
  switch (provider) {
    case 'google':
      return Boolean(config.oauth.google.clientId && config.oauth.google.clientSecret);
    case 'github':
      return Boolean(config.oauth.github.clientId && config.oauth.github.clientSecret);
    case 'slack':
      return Boolean(config.oauth.slack.clientId && config.oauth.slack.clientSecret);
    case 'notion':
      return Boolean((config.oauth.notion.clientId && config.oauth.notion.clientSecret) || config.oauth.notion.apiToken);
    case 'microsoft_outlook':
    case 'microsoft_onedrive':
      return Boolean(config.oauth.microsoft.clientId && config.oauth.microsoft.clientSecret);
    case 'zoom':
      return Boolean(config.oauth.zoom.clientId && config.oauth.zoom.clientSecret);
    case 'todoist':
      return Boolean(config.oauth.todoist.clientId && config.oauth.todoist.clientSecret);
    case 'asana':
      return Boolean(config.oauth.asana.clientId && config.oauth.asana.clientSecret);
    case 'gitlab':
      return Boolean(config.oauth.gitlab.clientId && config.oauth.gitlab.clientSecret);
    case 'bitbucket':
      return Boolean(config.oauth.bitbucket.clientId && config.oauth.bitbucket.clientSecret);
    case 'netlify':
      return Boolean(config.oauth.netlify.clientId && config.oauth.netlify.clientSecret);
    case 'hubspot':
      return Boolean(config.oauth.hubspot.clientId && config.oauth.hubspot.clientSecret);
    case 'zoho_crm':
    case 'zoho_books':
      return Boolean(config.oauth.zoho.clientId && config.oauth.zoho.clientSecret);
    case 'dropbox':
      return Boolean(config.oauth.dropbox.clientId && config.oauth.dropbox.clientSecret);
    case 'box':
      return Boolean(config.oauth.box.clientId && config.oauth.box.clientSecret);
    case 'miro':
      return Boolean(config.oauth.miro.clientId && config.oauth.miro.clientSecret);
    default:
      return true;
  }
}

function hasDirectCredentialsFallback(entry) {
  if (!Array.isArray(entry.credentialFields) || entry.credentialFields.length === 0) return false;
  if (entry.authType !== 'oauth2') return true;
  return Array.isArray(entry.authMethods) && entry.authMethods.some((m) => m !== 'oauth2');
}

function isProviderReady(entry) {
  if (entry.authType === 'oauth2') {
    if (checkOAuthConfigured(entry.provider)) return true;
    // Hybrid OAuth providers that also accept user-supplied API keys/PATs/tokens are connectable via credentials
    return hasDirectCredentialsFallback(entry);
  }
  return true;
}

function buildSetupInstructions(entry) {
  if (entry.envVars?.length && entry.authType === 'oauth2' && !checkOAuthConfigured(entry.provider)) {
    const base = `Configure ${entry.envVars.join(', ')} in backend environment variables to enable OAuth 2.0.`;
    if (hasDirectCredentialsFallback(entry)) {
      return `${base} Or connect directly with user credentials/token.`;
    }
    return base;
  }
  if (hasDirectCredentialsFallback(entry)) {
    return `Connect directly using ${entry.credentialFields.map((f) => f.label).join(' + ')}.`;
  }
  return `Built-in integration (${entry.authType}).`;
}

export function getCatalogWithStatus() {
  return PROVIDER_CATALOG.map((entry) => ({
    ...entry,
    actions: listProviderNodeTypes(entry.provider),
    accessOptions: getProviderAccessOptions(entry.provider),
    setupGuide: getProviderSetupGuide(entry.provider),
    oauthConfigured: checkOAuthConfigured(entry.provider),
    configured: isProviderReady(entry),
    supportsDirectCredentials: hasDirectCredentialsFallback(entry),
    setupInstructions: buildSetupInstructions(entry),
  }));
}

export function getCategories() {
  return INTEGRATION_CATEGORIES;
}

export function getProviderSpec(provider) {
  const entry = getProviderCatalogEntry(provider);
  if (!entry) return null;
  return {
    ...entry,
    actions: listProviderNodeTypes(entry.provider),
    accessOptions: getProviderAccessOptions(entry.provider),
    setupGuide: getProviderSetupGuide(entry.provider),
    oauthConfigured: checkOAuthConfigured(entry.provider),
    isConfigured: () => isProviderReady(entry),
    isOAuthConfigured: () => checkOAuthConfigured(entry.provider),
    setupInstructions: buildSetupInstructions(entry),
  };
}
