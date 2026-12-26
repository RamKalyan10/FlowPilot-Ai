/**
 * Verified allowlist of FlowPilot application routes for Copilot navigation.
 * Never allows arbitrary URLs, external redirects, or script execution.
 */
export const COPILOT_ROUTE_REGISTRY = {
  dashboard: '/dashboard',
  generator: '/generate',
  workflows: '/workflows',
  editor: '/editor/:workflowId',
  integrations: '/integrations',
  executions: '/executions',
  approvals: '/approvals',
  templates: '/templates',
  analytics: '/analytics',
  notifications: '/notifications',
  settings: '/settings',
};

export function resolveNavigationAction(action) {
  if (!action || typeof action !== 'object') return null;
  const routeKey = action.routeKey;
  const template = COPILOT_ROUTE_REGISTRY[routeKey];
  if (!template) return null;

  let path = template;
  const params = action.params || {};
  if (template.includes(':workflowId')) {
    const wfId = params.workflowId ? String(params.workflowId).replace(/[^a-zA-Z0-9_-]/g, '') : 'new';
    path = template.replace(':workflowId', wfId || 'new');
  }

  const query = action.query && typeof action.query === 'object' ? action.query : {};
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v));
    }
  }
  const queryString = qs.toString();
  return queryString ? `${path}?${queryString}` : path;
}

export function inferPageFromPathname(pathname = '/dashboard') {
  if (pathname === '/dashboard') return 'dashboard';
  if (pathname.startsWith('/generate')) return 'generator';
  if (pathname.startsWith('/workflows')) return 'workflows';
  if (pathname.startsWith('/editor')) return 'editor';
  if (pathname.startsWith('/integrations')) return 'integrations';
  if (pathname.startsWith('/executions')) return 'executions';
  if (pathname.startsWith('/approvals')) return 'approvals';
  if (pathname.startsWith('/templates')) return 'templates';
  if (pathname.startsWith('/analytics')) return 'analytics';
  if (pathname.startsWith('/notifications')) return 'notifications';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'dashboard';
}
