import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { providerFetch } from './shared.js';

export async function executeGitLab(action, config, creds) {
  const base = `${(creds.baseUrl || 'https://gitlab.com').replace(/\/$/, '')}/api/v4`;
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const pid = encodeURIComponent(config.projectId || '');

  if (action === 'gitlab.list_projects') {
    const qs = new URLSearchParams({ membership: String(config.membership ?? true), per_page: '25' });
    if (config.search) qs.set('search', config.search);
    const projects = await providerFetch(`${base}/projects?${qs.toString()}`, { headers }, { provider: 'GitLab' });
    return { projects };
  }
  if (action === 'gitlab.list_issues') {
    const state = config.state || 'opened';
    const issues = await providerFetch(`${base}/projects/${pid}/issues?state=${encodeURIComponent(state)}`, { headers }, { provider: 'GitLab' });
    return { issues };
  }
  if (action === 'gitlab.create_issue') {
    return providerFetch(
      `${base}/projects/${pid}/issues`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ title: config.title, description: config.description || '', labels: config.labels || '' }),
      },
      { provider: 'GitLab', supportsRetry: false }
    );
  }
  if (action === 'gitlab.update_issue') {
    return providerFetch(
      `${base}/projects/${pid}/issues/${encodeURIComponent(config.issueIid)}`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          ...(config.title ? { title: config.title } : {}),
          ...(config.description !== undefined ? { description: config.description } : {}),
          ...(config.stateEvent ? { state_event: config.stateEvent } : {}),
        }),
      },
      { provider: 'GitLab' }
    );
  }
  if (action === 'gitlab.list_merge_requests') {
    const mrs = await providerFetch(
      `${base}/projects/${pid}/merge_requests?state=${encodeURIComponent(config.state || 'opened')}`,
      { headers },
      { provider: 'GitLab' }
    );
    return { mergeRequests: mrs };
  }
  if (action === 'gitlab.get_pipeline_status') {
    if (config.pipelineId) {
      return providerFetch(`${base}/projects/${pid}/pipelines/${encodeURIComponent(config.pipelineId)}`, { headers }, { provider: 'GitLab' });
    }
    const pipelines = await providerFetch(`${base}/projects/${pid}/pipelines?per_page=10`, { headers }, { provider: 'GitLab' });
    return { pipelines };
  }
  if (action === 'gitlab.trigger_pipeline') {
    return providerFetch(
      `${base}/projects/${pid}/pipeline`,
      { method: 'POST', headers, body: JSON.stringify({ ref: config.ref || 'main' }) },
      { provider: 'GitLab', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported GitLab action: ${action}`, 400);
}

export async function executeBitbucket(action, config, creds) {
  const base = 'https://api.bitbucket.org/2.0';
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const ws = encodeURIComponent(config.workspace || '');
  const repo = encodeURIComponent(config.repoSlug || '');

  if (action === 'bitbucket.list_repositories') {
    return providerFetch(`${base}/repositories/${ws}`, { headers }, { provider: 'Bitbucket' });
  }
  if (action === 'bitbucket.list_pull_requests') {
    const state = encodeURIComponent(config.state || 'OPEN');
    return providerFetch(`${base}/repositories/${ws}/${repo}/pullrequests?state=${state}`, { headers }, { provider: 'Bitbucket' });
  }
  if (action === 'bitbucket.create_issue') {
    return providerFetch(
      `${base}/repositories/${ws}/${repo}/issues`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ title: config.title, content: { raw: config.content || '' } }),
      },
      { provider: 'Bitbucket', supportsRetry: false }
    );
  }
  if (action === 'bitbucket.list_pipelines') {
    return providerFetch(`${base}/repositories/${ws}/${repo}/pipelines/`, { headers }, { provider: 'Bitbucket' });
  }
  if (action === 'bitbucket.trigger_pipeline') {
    return providerFetch(
      `${base}/repositories/${ws}/${repo}/pipelines/`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          target: { ref_type: 'branch', type: 'pipeline_ref_target', ref_name: config.branch || 'main' },
        }),
      },
      { provider: 'Bitbucket', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Bitbucket action: ${action}`, 400);
}

export async function executeAzureDevOps(action, config, creds) {
  const auth = Buffer.from(`:${creds.accessToken}`).toString('base64');
  const org = encodeURIComponent(creds.organization || '');
  const proj = encodeURIComponent(config.project || '');
  const headers = { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' };

  if (action === 'azure_devops.list_projects') {
    return providerFetch(`https://dev.azure.com/${org}/_apis/projects?api-version=7.1`, { headers }, { provider: 'Azure DevOps' });
  }
  if (action === 'azure_devops.create_work_item') {
    const patch = [{ op: 'add', path: '/fields/System.Title', value: config.title }];
    if (config.description) patch.push({ op: 'add', path: '/fields/System.Description', value: config.description });
    const wt = encodeURIComponent(config.workItemType || 'Task');
    return providerFetch(
      `https://dev.azure.com/${org}/${proj}/_apis/wit/workitems/$${wt}?api-version=7.1`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json-patch+json' },
        body: JSON.stringify(patch),
      },
      { provider: 'Azure DevOps', supportsRetry: false }
    );
  }
  if (action === 'azure_devops.update_work_item') {
    const patch = [];
    if (config.title) patch.push({ op: 'add', path: '/fields/System.Title', value: config.title });
    if (config.state) patch.push({ op: 'add', path: '/fields/System.State', value: config.state });
    return providerFetch(
      `https://dev.azure.com/${org}/${proj}/_apis/wit/workitems/${encodeURIComponent(config.workItemId)}?api-version=7.1`,
      {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json-patch+json' },
        body: JSON.stringify(patch),
      },
      { provider: 'Azure DevOps' }
    );
  }
  if (action === 'azure_devops.list_repositories') {
    return providerFetch(`https://dev.azure.com/${org}/${proj}/_apis/git/repositories?api-version=7.1`, { headers }, { provider: 'Azure DevOps' });
  }
  if (action === 'azure_devops.list_builds') {
    const top = Math.min(Number(config.top || 10), 50);
    return providerFetch(`https://dev.azure.com/${org}/${proj}/_apis/build/builds?$top=${top}&api-version=7.1`, { headers }, { provider: 'Azure DevOps' });
  }
  if (action === 'azure_devops.trigger_pipeline') {
    return providerFetch(
      `https://dev.azure.com/${org}/${proj}/_apis/pipelines/${encodeURIComponent(config.pipelineId)}/runs?api-version=7.1`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          resources: { repositories: { self: { refName: config.branch || 'refs/heads/main' } } },
        }),
      },
      { provider: 'Azure DevOps', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Azure DevOps action: ${action}`, 400);
}

export async function executeJenkins(action, config, creds) {
  const auth = Buffer.from(`${creds.username}:${creds.apiToken || creds.accessToken}`).toString('base64');
  const base = (creds.baseUrl || '').replace(/\/$/, '');
  const headers = { Authorization: `Basic ${auth}` };
  const job = encodeURIComponent(config.jobName || '');

  if (action === 'jenkins.list_jobs') {
    return providerFetch(`${base}/api/json?tree=jobs[name,color,url]`, { headers }, { provider: 'Jenkins' });
  }
  if (action === 'jenkins.get_build_status') {
    const num = encodeURIComponent(config.buildNumber || 'lastBuild');
    return providerFetch(`${base}/job/${job}/${num}/api/json`, { headers }, { provider: 'Jenkins' });
  }
  if (action === 'jenkins.get_build_log') {
    const num = encodeURIComponent(config.buildNumber || 'lastBuild');
    const log = await providerFetch(`${base}/job/${job}/${num}/consoleText`, { headers }, { provider: 'Jenkins', rawText: true });
    return { consoleText: log.slice(-16000) };
  }
  if (action === 'jenkins.trigger_build') {
    const hasParams = config.parameters && Object.keys(config.parameters).length > 0;
    const qs = hasParams ? `?${new URLSearchParams(config.parameters).toString()}` : '';
    const endpoint = hasParams ? `${base}/job/${job}/buildWithParameters${qs}` : `${base}/job/${job}/build`;
    await providerFetch(endpoint, { method: 'POST', headers }, { provider: 'Jenkins', supportsRetry: false, rawText: true });
    return { triggered: true, jobName: config.jobName };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Jenkins action: ${action}`, 400);
}

export async function executeVercel(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const teamQs = creds.teamId ? `teamId=${encodeURIComponent(creds.teamId)}` : '';

  if (action === 'vercel.list_projects') {
    const qs = new URLSearchParams({ limit: String(config.limit || 20) });
    if (creds.teamId) qs.set('teamId', creds.teamId);
    return providerFetch(`https://api.vercel.com/v9/projects?${qs.toString()}`, { headers }, { provider: 'Vercel' });
  }
  if (action === 'vercel.list_deployments') {
    const qs = new URLSearchParams({ limit: String(config.limit || 10) });
    if (config.projectId) qs.set('projectId', config.projectId);
    if (creds.teamId) qs.set('teamId', creds.teamId);
    return providerFetch(`https://api.vercel.com/v6/deployments?${qs.toString()}`, { headers }, { provider: 'Vercel' });
  }
  if (action === 'vercel.get_deployment') {
    const suffix = teamQs ? `?${teamQs}` : '';
    return providerFetch(
      `https://api.vercel.com/v13/deployments/${encodeURIComponent(config.deploymentId)}${suffix}`,
      { headers },
      { provider: 'Vercel' }
    );
  }
  if (action === 'vercel.trigger_deployment') {
    const suffix = teamQs ? `?${teamQs}` : '';
    return providerFetch(
      `https://api.vercel.com/v13/deployments${suffix}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: config.name,
          deploymentId: config.deploymentId,
          target: config.target || 'production',
        }),
      },
      { provider: 'Vercel', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Vercel action: ${action}`, 400);
}

export async function executeNetlify(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const base = 'https://api.netlify.com/api/v1';

  if (action === 'netlify.list_sites') {
    const sites = await providerFetch(`${base}/sites`, { headers }, { provider: 'Netlify' });
    return { sites };
  }
  if (action === 'netlify.list_deploys') {
    const deploys = await providerFetch(`${base}/sites/${encodeURIComponent(config.siteId)}/deploys`, { headers }, { provider: 'Netlify' });
    return { deploys };
  }
  if (action === 'netlify.trigger_deploy') {
    return providerFetch(
      `${base}/sites/${encodeURIComponent(config.siteId)}/builds`,
      { method: 'POST', headers, body: JSON.stringify({ clear_cache: Boolean(config.clearCache) }) },
      { provider: 'Netlify', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Netlify action: ${action}`, 400);
}

export async function executeDockerHub(action, config, creds) {
  // Exchange username+PAT for Hub JWT if credentials exist
  let headers = {};
  if (creds?.username && creds?.accessToken) {
    const login = await providerFetch(
      'https://hub.docker.com/v2/users/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: creds.username, password: creds.accessToken }),
      },
      { provider: 'Docker Hub' }
    );
    if (login.token) headers = { Authorization: `JWT ${login.token}` };
  }

  const ns = encodeURIComponent(config.namespace || creds.username || '');
  const size = Math.min(Number(config.pageSize || 25), 100);

  if (action === 'docker_hub.list_repositories') {
    return providerFetch(`https://hub.docker.com/v2/repositories/${ns}/?page_size=${size}`, { headers }, { provider: 'Docker Hub' });
  }
  if (action === 'docker_hub.list_tags') {
    const repo = encodeURIComponent(config.repository || '');
    return providerFetch(`https://hub.docker.com/v2/repositories/${ns}/${repo}/tags/?page_size=${size}`, { headers }, { provider: 'Docker Hub' });
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Docker Hub action: ${action}`, 400);
}

export async function executeHubSpot(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const base = 'https://api.hubapi.com/crm/v3/objects';

  if (action === 'hubspot.list_objects') {
    const type = encodeURIComponent(config.objectType || 'contacts');
    const limit = Math.min(Number(config.limit || 20), 100);
    return providerFetch(`${base}/${type}?limit=${limit}`, { headers }, { provider: 'HubSpot' });
  }
  if (action === 'hubspot.search_objects') {
    const type = encodeURIComponent(config.objectType || 'contacts');
    return providerFetch(
      `${base}/${type}/search`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: config.query, limit: Math.min(Number(config.limit || 10), 100) }),
      },
      { provider: 'HubSpot' }
    );
  }
  if (action === 'hubspot.create_contact') {
    return providerFetch(
      `${base}/contacts`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          properties: {
            email: config.email,
            ...(config.firstname ? { firstname: config.firstname } : {}),
            ...(config.lastname ? { lastname: config.lastname } : {}),
            ...(config.phone ? { phone: config.phone } : {}),
            ...(config.company ? { company: config.company } : {}),
          },
        }),
      },
      { provider: 'HubSpot', supportsRetry: false }
    );
  }
  if (action === 'hubspot.update_contact') {
    return providerFetch(
      `${base}/contacts/${encodeURIComponent(config.contactId)}`,
      { method: 'PATCH', headers, body: JSON.stringify({ properties: config.properties || {} }) },
      { provider: 'HubSpot' }
    );
  }
  if (action === 'hubspot.create_company') {
    return providerFetch(
      `${base}/companies`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          properties: {
            name: config.name,
            ...(config.domain ? { domain: config.domain } : {}),
            ...(config.industry ? { industry: config.industry } : {}),
          },
        }),
      },
      { provider: 'HubSpot', supportsRetry: false }
    );
  }
  if (action === 'hubspot.create_deal') {
    return providerFetch(
      `${base}/deals`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          properties: {
            dealname: config.dealname,
            ...(config.amount ? { amount: config.amount } : {}),
            dealstage: config.dealstage || 'appointmentscheduled',
          },
        }),
      },
      { provider: 'HubSpot', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported HubSpot action: ${action}`, 400);
}

export async function executeZohoCrm(action, config, creds) {
  const base = `${(creds.regionDomain || 'https://www.zohoapis.in').replace(/\/$/, '')}/crm/v6`;
  const headers = { Authorization: `Zoho-oauthtoken ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const mod = encodeURIComponent(config.moduleName || 'Leads');

  if (action === 'zoho_crm.list_records') {
    return providerFetch(`${base}/${mod}?per_page=${Number(config.perPage || 20)}`, { headers }, { provider: 'Zoho CRM' });
  }
  if (action === 'zoho_crm.search_records') {
    return providerFetch(
      `${base}/${mod}/search?criteria=${encodeURIComponent(config.criteria || '')}`,
      { headers },
      { provider: 'Zoho CRM' }
    );
  }
  if (action === 'zoho_crm.create_record') {
    return providerFetch(
      `${base}/${mod}`,
      { method: 'POST', headers, body: JSON.stringify({ data: [config.data || {}] }) },
      { provider: 'Zoho CRM', supportsRetry: false }
    );
  }
  if (action === 'zoho_crm.update_record') {
    return providerFetch(
      `${base}/${mod}/${encodeURIComponent(config.recordId)}`,
      { method: 'PUT', headers, body: JSON.stringify({ data: [config.data || {}] }) },
      { provider: 'Zoho CRM' }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Zoho CRM action: ${action}`, 400);
}

export async function executeFreshsales(action, config, creds) {
  const base = `https://${creds.domain}/api`;
  const headers = { Authorization: `Token token=${creds.apiKey || creds.accessToken}`, 'Content-Type': 'application/json' };

  if (action === 'freshsales.search_records') {
    const qs = new URLSearchParams({ q: config.query || '', include: config.include || 'contact' });
    return providerFetch(`${base}/search?${qs.toString()}`, { headers }, { provider: 'Freshsales' });
  }
  const singular = { contacts: 'contact', leads: 'lead', deals: 'deal' }[config.entityType] || 'contact';
  const plural = encodeURIComponent(config.entityType || 'contacts');
  if (action === 'freshsales.create_record') {
    return providerFetch(
      `${base}/${plural}`,
      { method: 'POST', headers, body: JSON.stringify({ [singular]: config.payload || {} }) },
      { provider: 'Freshsales', supportsRetry: false }
    );
  }
  if (action === 'freshsales.update_record') {
    return providerFetch(
      `${base}/${plural}/${encodeURIComponent(config.recordId)}`,
      { method: 'PUT', headers, body: JSON.stringify({ [singular]: config.payload || {} }) },
      { provider: 'Freshsales' }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Freshsales action: ${action}`, 400);
}
