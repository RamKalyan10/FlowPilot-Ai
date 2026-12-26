import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { providerFetch } from './shared.js';

export async function executeMicrosoftOneDrive(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const base = 'https://graph.microsoft.com/v1.0/me/drive';

  if (action === 'microsoft_onedrive.list_files') {
    const clean = String(config.folderPath || '').replace(/^\/+|\/+$/g, '');
    const pathSegment = clean ? `root:/${encodeURI(clean)}:/children` : 'root/children';
    const top = Math.min(Number(config.top || 25), 100);
    return providerFetch(`${base}/${pathSegment}?$top=${top}`, { headers }, { provider: 'OneDrive' });
  }
  if (action === 'microsoft_onedrive.search_files') {
    const q = encodeURIComponent(config.query || '');
    return providerFetch(`${base}/root/search(q='${q}')`, { headers }, { provider: 'OneDrive' });
  }
  if (action === 'microsoft_onedrive.upload_file') {
    const clean = String(config.path || 'file.txt').replace(/^\/+/, '');
    return providerFetch(
      `${base}/root:/${encodeURI(clean)}:/content`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'text/plain' },
        body: String(config.content || ''),
      },
      { provider: 'OneDrive' }
    );
  }
  if (action === 'microsoft_onedrive.download_file') {
    const content = await providerFetch(
      `${base}/items/${encodeURIComponent(config.itemId)}/content`,
      { headers: { Authorization: `Bearer ${creds.accessToken}` } },
      { provider: 'OneDrive', rawText: true }
    );
    return { itemId: config.itemId, content };
  }
  if (action === 'microsoft_onedrive.create_folder') {
    const parent = String(config.parentPath || '').replace(/^\/+|\/+$/g, '');
    const endpoint = parent ? `${base}/root:/${encodeURI(parent)}:/children` : `${base}/root/children`;
    return providerFetch(
      endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: config.folderName, folder: {}, '@microsoft.graph.conflictBehavior': 'rename' }),
      },
      { provider: 'OneDrive' }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported OneDrive action: ${action}`, 400);
}

export async function executeDropbox(action, config, creds) {
  const token = creds.accessToken;
  const jsonHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  if (action === 'dropbox.list_folder') {
    return providerFetch(
      'https://api.dropboxapi.com/2/files/list_folder',
      { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ path: config.path || '' }) },
      { provider: 'Dropbox' }
    );
  }
  if (action === 'dropbox.search_files') {
    return providerFetch(
      'https://api.dropboxapi.com/2/files/search_v2',
      {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({
          query: config.query || '',
          options: config.path ? { path: config.path } : undefined,
        }),
      },
      { provider: 'Dropbox' }
    );
  }
  if (action === 'dropbox.upload_file') {
    const normalizedPath = config.path.startsWith('/') ? config.path : `/${config.path}`;
    return providerFetch(
      'https://content.dropboxapi.com/2/files/upload',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'Dropbox-API-Arg': JSON.stringify({
            path: normalizedPath,
            mode: config.mode || 'overwrite',
            autorename: true,
          }),
        },
        body: String(config.content || ''),
      },
      { provider: 'Dropbox' }
    );
  }
  if (action === 'dropbox.download_file') {
    const normalizedPath = config.path.startsWith('/') ? config.path : `/${config.path}`;
    const content = await providerFetch(
      'https://content.dropboxapi.com/2/files/download',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Dropbox-API-Arg': JSON.stringify({ path: normalizedPath }),
        },
      },
      { provider: 'Dropbox', rawText: true }
    );
    return { path: normalizedPath, content };
  }
  if (action === 'dropbox.create_folder') {
    const normalizedPath = config.path.startsWith('/') ? config.path : `/${config.path}`;
    return providerFetch(
      'https://api.dropboxapi.com/2/files/create_folder_v2',
      { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ path: normalizedPath, autorename: true }) },
      { provider: 'Dropbox' }
    );
  }
  if (action === 'dropbox.create_shared_link') {
    const normalizedPath = config.path.startsWith('/') ? config.path : `/${config.path}`;
    return providerFetch(
      'https://api.dropboxapi.com/2/sharing/create_shared_link_with_settings',
      { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ path: normalizedPath }) },
      { provider: 'Dropbox' }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Dropbox action: ${action}`, 400);
}

export async function executeBox(action, config, creds) {
  const token = creds.accessToken;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const base = 'https://api.box.com/2.0';

  if (action === 'box.list_folder') {
    return providerFetch(`${base}/folders/${encodeURIComponent(config.folderId || '0')}/items`, { headers }, { provider: 'Box' });
  }
  if (action === 'box.search_files') {
    return providerFetch(`${base}/search?query=${encodeURIComponent(config.query || '')}`, { headers }, { provider: 'Box' });
  }
  if (action === 'box.upload_file') {
    const form = new FormData();
    form.append('attributes', JSON.stringify({ name: config.fileName, parent: { id: config.folderId || '0' } }));
    form.append('file', new Blob([String(config.content || '')], { type: 'text/plain' }), config.fileName);
    return providerFetch(
      'https://upload.box.com/api/2.0/files/content',
      { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form },
      { provider: 'Box' }
    );
  }
  if (action === 'box.download_file') {
    const content = await providerFetch(
      `${base}/files/${encodeURIComponent(config.fileId)}/content`,
      { headers: { Authorization: `Bearer ${token}` } },
      { provider: 'Box', rawText: true }
    );
    return { fileId: config.fileId, content };
  }
  if (action === 'box.create_folder') {
    return providerFetch(
      `${base}/folders`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: config.name, parent: { id: config.parentFolderId || '0' } }),
      },
      { provider: 'Box' }
    );
  }
  if (action === 'box.create_shared_link') {
    return providerFetch(
      `${base}/files/${encodeURIComponent(config.fileId)}?fields=shared_link`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify({ shared_link: { access: config.access || 'company' } }),
      },
      { provider: 'Box' }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Box action: ${action}`, 400);
}

export async function executeMiro(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const base = 'https://api.miro.com/v2';

  if (action === 'miro.list_boards') {
    const q = config.query ? `?query=${encodeURIComponent(config.query)}` : '';
    return providerFetch(`${base}/boards${q}`, { headers }, { provider: 'Miro' });
  }
  if (action === 'miro.list_items') {
    const q = config.type ? `?type=${encodeURIComponent(config.type)}` : '';
    return providerFetch(`${base}/boards/${encodeURIComponent(config.boardId)}/items${q}`, { headers }, { provider: 'Miro' });
  }
  if (action === 'miro.create_sticky_note') {
    return providerFetch(
      `${base}/boards/${encodeURIComponent(config.boardId)}/sticky_notes`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          data: { content: config.content, shape: config.shape || 'square' },
          style: { fillColor: config.fillColor || 'light_yellow' },
        }),
      },
      { provider: 'Miro' }
    );
  }
  if (action === 'miro.update_item') {
    return providerFetch(
      `${base}/boards/${encodeURIComponent(config.boardId)}/sticky_notes/${encodeURIComponent(config.itemId)}`,
      { method: 'PATCH', headers, body: JSON.stringify({ data: { content: config.content } }) },
      { provider: 'Miro' }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Miro action: ${action}`, 400);
}

export async function executeTally(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.apiKey || creds.accessToken}` };
  const base = 'https://api.tally.so';

  if (action === 'tally.list_forms') {
    return providerFetch(`${base}/forms?limit=${Math.min(Number(config.limit || 25), 100)}`, { headers }, { provider: 'Tally' });
  }
  if (action === 'tally.list_submissions') {
    return providerFetch(
      `${base}/forms/${encodeURIComponent(config.formId)}/submissions?page=${Number(config.page || 1)}`,
      { headers },
      { provider: 'Tally' }
    );
  }
  if (action === 'tally.get_submission') {
    return providerFetch(
      `${base}/forms/${encodeURIComponent(config.formId)}/submissions/${encodeURIComponent(config.submissionId)}`,
      { headers },
      { provider: 'Tally' }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Tally action: ${action}`, 400);
}

export async function executeZohoBooks(action, config, creds) {
  const base = `${(creds.regionDomain || 'https://www.zohoapis.in').replace(/\/$/, '')}/books/v3`;
  const headers = { Authorization: `Zoho-oauthtoken ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const orgId = config.organizationId || creds.organizationId || '';
  const orgQs = orgId ? `organization_id=${encodeURIComponent(orgId)}` : '';

  if (action === 'zoho_books.list_organizations') {
    return providerFetch(`${base}/organizations`, { headers }, { provider: 'Zoho Books' });
  }
  if (action === 'zoho_books.list_contacts') {
    const qs = new URLSearchParams();
    if (orgId) qs.set('organization_id', orgId);
    if (config.contactType && config.contactType !== 'all') qs.set('contact_type', config.contactType);
    return providerFetch(`${base}/contacts?${qs.toString()}`, { headers }, { provider: 'Zoho Books' });
  }
  if (action === 'zoho_books.list_invoices') {
    const qs = new URLSearchParams();
    if (orgId) qs.set('organization_id', orgId);
    if (config.status) qs.set('status', config.status);
    return providerFetch(`${base}/invoices?${qs.toString()}`, { headers }, { provider: 'Zoho Books' });
  }
  if (action === 'zoho_books.get_invoice') {
    const suffix = orgQs ? `?${orgQs}` : '';
    return providerFetch(`${base}/invoices/${encodeURIComponent(config.invoiceId)}${suffix}`, { headers }, { provider: 'Zoho Books' });
  }
  if (action === 'zoho_books.list_expenses') {
    const suffix = orgQs ? `?${orgQs}` : '';
    return providerFetch(`${base}/expenses${suffix}`, { headers }, { provider: 'Zoho Books' });
  }
  if (action === 'zoho_books.create_invoice') {
    const suffix = orgQs ? `?${orgQs}` : '';
    return providerFetch(
      `${base}/invoices${suffix}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          customer_id: config.customerId,
          line_items: config.lineItems || [],
          ...(config.date ? { date: config.date } : {}),
          ...(config.dueDate ? { due_date: config.dueDate } : {}),
        }),
      },
      { provider: 'Zoho Books', supportsRetry: false }
    );
  }
  if (action === 'zoho_books.update_invoice') {
    const suffix = orgQs ? `?${orgQs}` : '';
    return providerFetch(
      `${base}/invoices/${encodeURIComponent(config.invoiceId)}${suffix}`,
      { method: 'PUT', headers, body: JSON.stringify(config.payload || {}) },
      { provider: 'Zoho Books', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Zoho Books action: ${action}`, 400);
}

export async function executeGoogleGemini(action, config, creds) {
  const apiKey = creds.apiKey || creds.accessToken;
  const base = 'https://generativelanguage.googleapis.com/v1beta';

  if (action === 'google_gemini.list_models') {
    const d = await providerFetch(`${base}/models?key=${encodeURIComponent(apiKey)}`, {}, { provider: 'Google Gemini' });
    const models = (d.models || []).map((m) => ({
      id: m.name?.replace(/^models\//, ''),
      displayName: m.displayName,
      methods: m.supportedGenerationMethods || [],
    }));
    return { models };
  }

  const model = config.model || creds.defaultModel || 'gemini-2.5-flash';
  const payload = {
    contents: [{ role: 'user', parts: [{ text: String(config.prompt || '') }] }],
    generationConfig: {
      temperature: Number(config.temperature ?? 0.2),
      ...(config.maxOutputTokens ? { maxOutputTokens: Number(config.maxOutputTokens) } : {}),
    },
  };
  if (config.systemInstruction) {
    payload.systemInstruction = { parts: [{ text: String(config.systemInstruction) }] };
  }
  if (action === 'google_gemini.generate_structured') {
    payload.generationConfig.responseMimeType = 'application/json';
    if (config.responseSchema) payload.generationConfig.responseSchema = config.responseSchema;
  }

  const data = await providerFetch(
    `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
    { provider: 'Google Gemini' }
  );

  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (action === 'google_gemini.generate_structured') {
    try {
      return { model, data: JSON.parse(text), usage: data.usageMetadata || null };
    } catch {
      return { model, text, parseError: 'Response was not valid JSON', usage: data.usageMetadata || null };
    }
  }
  return { model, text, usage: data.usageMetadata || null };
}

export async function executeGroq(action, config, creds) {
  const apiKey = creds.apiKey || creds.accessToken;
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  const base = 'https://api.groq.com/openai/v1';

  if (action === 'groq.list_models') {
    const d = await providerFetch(`${base}/models`, { headers }, { provider: 'Groq' });
    return { models: (d.data || []).map((m) => ({ id: m.id, ownedBy: m.owned_by })) };
  }

  const model = config.model || creds.defaultModel || 'llama-3.3-70b-versatile';
  const messages = [];
  if (config.systemPrompt) messages.push({ role: 'system', content: String(config.systemPrompt) });
  if (action === 'groq.generate_structured') {
    messages.push({
      role: 'system',
      content: `Respond ONLY with valid JSON matching schema: ${JSON.stringify(config.responseSchema || {})}`,
    });
  }
  messages.push({ role: 'user', content: String(config.prompt || '') });

  const body = {
    model,
    messages,
    temperature: Number(config.temperature ?? 0.2),
    max_tokens: Number(config.maxTokens || 2048),
    ...(action === 'groq.generate_structured' ? { response_format: { type: 'json_object' } } : {}),
  };

  const data = await providerFetch(
    `${base}/chat/completions`,
    { method: 'POST', headers, body: JSON.stringify(body) },
    { provider: 'Groq' }
  );
  const text = data.choices?.[0]?.message?.content || '';
  if (action === 'groq.generate_structured') {
    try {
      return { model, data: JSON.parse(text), usage: data.usage || null };
    } catch {
      return { model, text, parseError: 'Response was not valid JSON', usage: data.usage || null };
    }
  }
  return { model, text, usage: data.usage || null };
}
