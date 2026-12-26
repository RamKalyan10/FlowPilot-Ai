import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { providerFetch } from './shared.js';

export async function executeTelegram(action, config, creds) {
  const base = `https://api.telegram.org/bot${encodeURIComponent(creds.botToken || creds.accessToken)}`;

  if (action === 'telegram.send_message') {
    const body = {
      chat_id: config.chatId,
      text: String(config.text || ''),
      disable_notification: Boolean(config.disableNotification),
    };
    if (config.parseMode && config.parseMode !== 'Plain') body.parse_mode = config.parseMode;
    const data = await providerFetch(
      `${base}/sendMessage`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      { provider: 'Telegram', supportsRetry: false }
    );
    if (!data.ok) throw new AppError(ERROR_CODES.EXTERNAL_API_ERROR, data.description || 'Telegram error', 400);
    return {
      messageId: data.result?.message_id,
      chatId: String(data.result?.chat?.id ?? config.chatId),
      date: data.result?.date,
      result: data.result,
    };
  }

  if (action === 'telegram.send_media') {
    const mediaType = config.mediaType === 'document' ? 'document' : 'photo';
    const method = mediaType === 'document' ? 'sendDocument' : 'sendPhoto';
    const payload = {
      chat_id: config.chatId,
      [mediaType]: config.mediaUrl,
      ...(config.caption ? { caption: config.caption } : {}),
    };
    const data = await providerFetch(
      `${base}/${method}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
      { provider: 'Telegram', supportsRetry: false }
    );
    return data.result || data;
  }

  if (action === 'telegram.get_updates') {
    const qs = new URLSearchParams({ limit: String(config.limit || 20) });
    if (config.offset !== undefined && config.offset !== null) qs.set('offset', String(config.offset));
    const data = await providerFetch(`${base}/getUpdates?${qs.toString()}`, {}, { provider: 'Telegram' });
    return { updates: data.result || [], count: (data.result || []).length };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Telegram action: ${action}`, 400);
}

export async function executeMicrosoftOutlook(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const base = 'https://graph.microsoft.com/v1.0/me';

  if (action === 'microsoft_outlook.list_emails') {
    const qs = new URLSearchParams({ $top: String(Math.min(Number(config.top || 10), 50)) });
    if (config.search) qs.set('$search', `"${String(config.search).replace(/"/g, '')}"`);
    const data = await providerFetch(`${base}/messages?${qs.toString()}`, { headers }, { provider: 'Microsoft Outlook' });
    return { messages: data.value || [] };
  }

  if (action === 'microsoft_outlook.get_email') {
    const expand = config.includeAttachments ? '?$expand=attachments' : '';
    return providerFetch(
      `${base}/messages/${encodeURIComponent(config.messageId)}${expand}`,
      { headers },
      { provider: 'Microsoft Outlook' }
    );
  }

  const buildRecipients = (raw) =>
    String(raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((address) => ({ emailAddress: { address } }));

  if (action === 'microsoft_outlook.send_email') {
    await providerFetch(
      `${base}/sendMail`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: {
            subject: config.subject,
            body: { contentType: config.contentType || 'Text', content: config.body || '' },
            toRecipients: buildRecipients(config.to),
            ...(config.cc ? { ccRecipients: buildRecipients(config.cc) } : {}),
          },
          saveToSentItems: true,
        }),
      },
      { provider: 'Microsoft Outlook', supportsRetry: false }
    );
    return { sent: true, to: config.to, subject: config.subject };
  }

  if (action === 'microsoft_outlook.create_draft') {
    return providerFetch(
      `${base}/messages`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          subject: config.subject,
          body: { contentType: 'Text', content: config.body || '' },
          toRecipients: buildRecipients(config.to),
        }),
      },
      { provider: 'Microsoft Outlook' }
    );
  }

  if (action === 'microsoft_outlook.list_calendar_events') {
    const top = Math.min(Number(config.top || 10), 50);
    const data = await providerFetch(`${base}/events?$top=${top}`, { headers }, { provider: 'Microsoft Outlook' });
    return { events: data.value || [] };
  }

  if (action === 'microsoft_outlook.create_calendar_event') {
    return providerFetch(
      `${base}/events`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          subject: config.subject,
          body: { contentType: 'Text', content: config.body || '' },
          start: { dateTime: config.startDateTime, timeZone: config.timeZone || 'UTC' },
          end: { dateTime: config.endDateTime, timeZone: config.timeZone || 'UTC' },
        }),
      },
      { provider: 'Microsoft Outlook', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Outlook action: ${action}`, 400);
}

export async function executeZoom(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };

  if (action === 'zoom.get_current_user') {
    return providerFetch('https://api.zoom.us/v2/users/me', { headers }, { provider: 'Zoom' });
  }
  if (action === 'zoom.list_meetings') {
    const qs = new URLSearchParams({
      type: config.type || 'upcoming',
      page_size: String(Math.min(Number(config.pageSize || 20), 100)),
    });
    return providerFetch(`https://api.zoom.us/v2/users/me/meetings?${qs.toString()}`, { headers }, { provider: 'Zoom' });
  }
  if (action === 'zoom.get_meeting') {
    return providerFetch(
      `https://api.zoom.us/v2/meetings/${encodeURIComponent(config.meetingId)}`,
      { headers },
      { provider: 'Zoom' }
    );
  }
  if (action === 'zoom.create_meeting') {
    return providerFetch(
      'https://api.zoom.us/v2/users/me/meetings',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          topic: config.topic,
          type: 2,
          start_time: config.startTime,
          duration: Math.min(Number(config.duration || 30), 240),
          timezone: config.timezone || 'UTC',
          agenda: config.agenda || '',
        }),
      },
      { provider: 'Zoom', supportsRetry: false }
    );
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Zoom action: ${action}`, 400);
}

export async function executeTodoist(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const base = 'https://api.todoist.com/rest/v2';

  if (action === 'todoist.list_projects') {
    const projects = await providerFetch(`${base}/projects`, { headers }, { provider: 'Todoist' });
    return { projects };
  }
  if (action === 'todoist.list_tasks') {
    const qs = new URLSearchParams();
    if (config.projectId) qs.set('project_id', config.projectId);
    if (config.filter) qs.set('filter', config.filter);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const tasks = await providerFetch(`${base}/tasks${suffix}`, { headers }, { provider: 'Todoist' });
    return { tasks };
  }
  if (action === 'todoist.create_task') {
    return providerFetch(
      `${base}/tasks`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          content: config.content,
          description: config.description,
          project_id: config.projectId,
          due_string: config.dueString,
          priority: config.priority || 1,
        }),
      },
      { provider: 'Todoist', supportsRetry: false }
    );
  }
  if (action === 'todoist.update_task') {
    return providerFetch(
      `${base}/tasks/${encodeURIComponent(config.taskId)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...(config.content ? { content: config.content } : {}),
          ...(config.description !== undefined ? { description: config.description } : {}),
          ...(config.dueString ? { due_string: config.dueString } : {}),
          ...(config.priority ? { priority: config.priority } : {}),
        }),
      },
      { provider: 'Todoist' }
    );
  }
  if (action === 'todoist.complete_task') {
    await providerFetch(`${base}/tasks/${encodeURIComponent(config.taskId)}/close`, { method: 'POST', headers }, { provider: 'Todoist' });
    return { completed: true, taskId: config.taskId };
  }
  if (action === 'todoist.reopen_task') {
    await providerFetch(`${base}/tasks/${encodeURIComponent(config.taskId)}/reopen`, { method: 'POST', headers }, { provider: 'Todoist' });
    return { reopened: true, taskId: config.taskId };
  }
  if (action === 'todoist.delete_task') {
    await providerFetch(`${base}/tasks/${encodeURIComponent(config.taskId)}`, { method: 'DELETE', headers }, { provider: 'Todoist' });
    return { deleted: true, taskId: config.taskId };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Todoist action: ${action}`, 400);
}

export async function executeAsana(action, config, creds) {
  const headers = { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' };
  const base = 'https://app.asana.com/api/1.0';

  if (action === 'asana.list_workspaces') {
    const res = await providerFetch(`${base}/workspaces`, { headers }, { provider: 'Asana' });
    return { workspaces: res.data || [] };
  }
  if (action === 'asana.list_projects') {
    const res = await providerFetch(
      `${base}/projects?workspace=${encodeURIComponent(config.workspaceGid)}`,
      { headers },
      { provider: 'Asana' }
    );
    return { projects: res.data || [] };
  }
  if (action === 'asana.list_tasks') {
    const res = await providerFetch(
      `${base}/tasks?project=${encodeURIComponent(config.projectGid)}`,
      { headers },
      { provider: 'Asana' }
    );
    return { tasks: res.data || [] };
  }
  if (action === 'asana.create_task') {
    const res = await providerFetch(
      `${base}/tasks`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          data: {
            name: config.name,
            notes: config.notes || '',
            ...(config.workspaceGid ? { workspace: config.workspaceGid } : {}),
            ...(config.projectGid ? { projects: [config.projectGid] } : {}),
            ...(config.assignee ? { assignee: config.assignee } : {}),
            ...(config.dueOn ? { due_on: config.dueOn } : {}),
          },
        }),
      },
      { provider: 'Asana', supportsRetry: false }
    );
    return res.data || res;
  }
  if (action === 'asana.update_task') {
    const res = await providerFetch(
      `${base}/tasks/${encodeURIComponent(config.taskGid)}`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          data: {
            ...(config.name ? { name: config.name } : {}),
            ...(config.notes !== undefined ? { notes: config.notes } : {}),
            ...(config.assignee ? { assignee: config.assignee } : {}),
            ...(config.completed !== undefined ? { completed: Boolean(config.completed) } : {}),
            ...(config.dueOn ? { due_on: config.dueOn } : {}),
          },
        }),
      },
      { provider: 'Asana' }
    );
    return res.data || res;
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported Asana action: ${action}`, 400);
}
