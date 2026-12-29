import { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, Cog, Folder, ShieldAlert, X } from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';

const PRESETS = [
  { id: 'every_minute', label: 'Every Minute', build: () => '* * * * *' },
  { id: 'hourly', label: 'Hourly', build: ({ minute }) => `${minute} * * * *` },
  { id: 'daily', label: 'Daily', build: ({ minute, hour }) => `${minute} ${hour} * * *` },
  { id: 'weekdays', label: 'Weekdays (Mon–Fri)', build: ({ minute, hour }) => `${minute} ${hour} * * 1-5` },
  { id: 'weekly', label: 'Weekly', build: ({ minute, hour, weekday }) => `${minute} ${hour} * * ${weekday}` },
  { id: 'monthly', label: 'Monthly', build: ({ minute, hour, monthDay }) => `${minute} ${hour} ${monthDay} * *` },
  { id: 'custom', label: 'Custom Cron', build: ({ customCron }) => customCron || '0 9 * * *' },
];

const TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

function detectPreset(cron = '') {
  const parts = String(cron || '').trim().split(/\s+/);
  if (parts.length !== 5) return 'custom';
  if (cron === '* * * * *') return 'every_minute';
  if (parts[1] === '*' && parts[2] === '*' && parts[3] === '*' && parts[4] === '*') return 'hourly';
  if (parts[2] === '*' && parts[3] === '*' && parts[4] === '*') return 'daily';
  if (parts[2] === '*' && parts[3] === '*' && parts[4] === '1-5') return 'weekdays';
  if (parts[2] === '*' && parts[3] === '*' && /^[0-6]$/.test(parts[4])) return 'weekly';
  if (/^\d+$/.test(parts[2]) && parts[3] === '*' && parts[4] === '*') return 'monthly';
  return 'custom';
}

function describeSchedule(cron, timezone) {
  const preset = detectPreset(cron);
  const parts = String(cron || '').trim().split(/\s+/);
  const hh = (parts[1] || '0').padStart(2, '0');
  const mm = (parts[0] || '0').padStart(2, '0');
  if (preset === 'every_minute') return `Runs every minute (${timezone})`;
  if (preset === 'hourly') return `Runs hourly at minute :${mm} (${timezone})`;
  if (preset === 'daily') return `Runs every day at ${hh}:${mm} (${timezone})`;
  if (preset === 'weekdays') return `Runs Monday–Friday at ${hh}:${mm} (${timezone})`;
  if (preset === 'weekly') {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return `Runs every ${days[Number(parts[4])] || 'week'} at ${hh}:${mm} (${timezone})`;
  }
  if (preset === 'monthly') return `Runs day ${parts[2]} of each month at ${hh}:${mm} (${timezone})`;
  return `Cron: ${cron} (${timezone})`;
}

export function WorkflowSettingsModal({
  open,
  onClose,
  workflowId,
  workflowName,
  description,
  folder,
  tags = [],
  settings = {},
  triggerConfig = null,
  isScheduled = false,
  workflows = [],
  onApplied,
}) {
  const [tab, setTab] = useState('general');
  const [name, setName] = useState(workflowName || '');
  const [desc, setDesc] = useState(description || '');
  const [folderVal, setFolderVal] = useState(folder || 'General');
  const [tagsText, setTagsText] = useState((tags || []).join(', '));

  const [timeoutSec, setTimeoutSec] = useState(settings.executionTimeoutSeconds ?? 300);
  const [errorPolicy, setErrorPolicy] = useState(settings.errorPolicy || 'stop');
  const [maxRetries, setMaxRetries] = useState(settings.maxRetries ?? 1);
  const [retryDelayMs, setRetryDelayMs] = useState(settings.retryDelayMs ?? 1500);
  const [concurrencyLimit, setConcurrencyLimit] = useState(settings.concurrencyLimit ?? 5);
  const [executionOrder, setExecutionOrder] = useState(settings.executionOrder || 'v1_topological');
  const [approvalPolicy, setApprovalPolicy] = useState(settings.approvalPolicy || 'workspace_default');
  const [errorWorkflowId, setErrorWorkflowId] = useState(settings.errorWorkflowId || '');
  const [saveProgress, setSaveProgress] = useState(settings.saveExecutionProgress ?? true);
  const [saveSuccessData, setSaveSuccessData] = useState(settings.saveSuccessfulData ?? true);
  const [saveFailedData, setSaveFailedData] = useState(settings.saveFailedData ?? true);

  const initialCron = triggerConfig?.cron || '0 9 * * *';
  const [scheduleEnabled, setScheduleEnabled] = useState(Boolean(isScheduled));
  const [preset, setPreset] = useState(() => detectPreset(initialCron));
  const [timeStr, setTimeStr] = useState('09:00');
  const [minute, setMinute] = useState('0');
  const [weekday, setWeekday] = useState('1');
  const [monthDay, setMonthDay] = useState('1');
  const [customCron, setCustomCron] = useState(initialCron);
  const [timezone, setTimezone] = useState(triggerConfig?.timezone || settings.timezone || 'Asia/Kolkata');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(workflowName || '');
    setDesc(description || '');
    setFolderVal(folder || 'General');
    setTagsText((tags || []).join(', '));
    setTimeoutSec(settings.executionTimeoutSeconds ?? 300);
    setErrorPolicy(settings.errorPolicy || 'stop');
    setMaxRetries(settings.maxRetries ?? 1);
    setRetryDelayMs(settings.retryDelayMs ?? 1500);
    setConcurrencyLimit(settings.concurrencyLimit ?? 5);
    setExecutionOrder(settings.executionOrder || 'v1_topological');
    setApprovalPolicy(settings.approvalPolicy || 'workspace_default');
    setErrorWorkflowId(settings.errorWorkflowId || '');
    setSaveProgress(settings.saveExecutionProgress ?? true);
    setSaveSuccessData(settings.saveSuccessfulData ?? true);
    setSaveFailedData(settings.saveFailedData ?? true);

    const cron = triggerConfig?.cron || '0 9 * * *';
    const parts = cron.trim().split(/\s+/);
    const detected = detectPreset(cron);
    setPreset(detected);
    setCustomCron(cron);
    setScheduleEnabled(Boolean(isScheduled));
    setTimezone(triggerConfig?.timezone || settings.timezone || 'Asia/Kolkata');
    if (parts.length === 5 && /^\d+$/.test(parts[0])) {
      setMinute(parts[0]);
      if (/^\d+$/.test(parts[1])) {
        setTimeStr(`${parts[1].padStart(2, '0')}:${parts[0].padStart(2, '0')}`);
      }
      if (/^[0-6]$/.test(parts[4])) setWeekday(parts[4]);
      if (/^\d+$/.test(parts[2])) setMonthDay(parts[2]);
    }
    setError('');
  }, [open, workflowName, description, folder, tags, settings, triggerConfig, isScheduled]);

  const effectiveCron = useMemo(() => {
    const [hStr, mStr] = (timeStr || '09:00').split(':');
    const hourNum = Number.isFinite(Number(hStr)) ? Number(hStr) : 9;
    const minNum = preset === 'hourly' ? Number(minute || 0) : Number.isFinite(Number(mStr)) ? Number(mStr) : 0;
    const spec = PRESETS.find((p) => p.id === preset) || PRESETS[2];
    return spec.build({ minute: minNum, hour: hourNum, weekday, monthDay, customCron });
  }, [preset, timeStr, minute, weekday, monthDay, customCron]);

  if (!open) return null;

  async function handleSave() {
    setError('');
    const parsedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      name: name.trim() || 'Untitled Workflow',
      description: desc.trim(),
      folder: folderVal.trim() || 'General',
      tags: parsedTags,
      settings: {
        executionTimeoutSeconds: Number(timeoutSec) || 300,
        errorPolicy,
        maxRetries: Number(maxRetries) || 0,
        retryDelayMs: Number(retryDelayMs) || 1500,
        concurrencyLimit: Number(concurrencyLimit) || 5,
        executionOrder,
        approvalPolicy,
        timezone,
        errorWorkflowId: errorWorkflowId || null,
        saveExecutionProgress: Boolean(saveProgress),
        saveSuccessfulData: Boolean(saveSuccessData),
        saveFailedData: Boolean(saveFailedData),
      },
      ...(scheduleEnabled
        ? {
            schedule: {
              cron: effectiveCron,
              timezone,
              enabled: true,
            },
          }
        : {}),
    };

    if (!workflowId || workflowId === 'new') {
      onApplied?.({ localPayload: payload });
      onClose();
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest(`/workflows/${workflowId}/settings`, {
        method: 'PATCH',
        body: payload,
      });
      onApplied?.({ workflow: res.workflow, validation: res.validation, localPayload: payload });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save workflow settings');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--hairline)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Cog className="h-4 w-4 text-accent" />
            <div>
              <h2 className="text-sm font-semibold">Workflow Settings</h2>
              <p className="text-[11px] text-muted-foreground">Configure metadata, execution policies, schedules, and error workflows</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-[var(--hairline)] bg-surface/50 px-5 pt-2.5">
          {[
            { id: 'general', label: 'General', icon: Folder },
            { id: 'execution', label: 'Execution', icon: Cog },
            { id: 'schedule', label: 'Schedule', icon: Calendar },
            { id: 'errors', label: 'Error Workflow', icon: ShieldAlert },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-xs font-medium transition-colors ${
                tab === id ? 'border-accent text-accent' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {tab === 'general' && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Workflow Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Description</label>
                <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What business process does this workflow automate?" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Folder</label>
                  <Input value={folderVal} onChange={(e) => setFolderVal(e.target.value)} placeholder="General, Ops, Engineering..." />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Tags (comma-separated)</label>
                  <Input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="daily, gmail, reporting" />
                </div>
              </div>
            </div>
          )}

          {tab === 'execution' && (
            <div className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Execution Timeout (seconds)</label>
                  <Input type="number" min={10} max={3600} value={timeoutSec} onChange={(e) => setTimeoutSec(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Concurrency Limit</label>
                  <Input type="number" min={1} max={50} value={concurrencyLimit} onChange={(e) => setConcurrencyLimit(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Error Policy</label>
                  <Select value={errorPolicy} onChange={(e) => setErrorPolicy(e.target.value)}>
                    <option value="stop">Stop Workflow on Failure</option>
                    <option value="retry">Retry Failed Step</option>
                    <option value="continue">Continue Branch Execution</option>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Default Node Retries</label>
                  <Input type="number" min={0} max={10} value={maxRetries} onChange={(e) => setMaxRetries(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Retry Delay (ms)</label>
                  <Input type="number" min={100} max={60000} value={retryDelayMs} onChange={(e) => setRetryDelayMs(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Execution Order</label>
                  <Select value={executionOrder} onChange={(e) => setExecutionOrder(e.target.value)}>
                    <option value="v1_topological">Topological Graph Order</option>
                    <option value="sequential">Strict Sequential Branches</option>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Human Approval Policy</label>
                <Select value={approvalPolicy} onChange={(e) => setApprovalPolicy(e.target.value)}>
                  <option value="workspace_default">Workspace Default</option>
                  <option value="always_require">Require Approval Before Mutations</option>
                  <option value="never">Auto-Execute Non-Approval Nodes</option>
                </Select>
              </div>
              <div className="grid gap-2 pt-1 sm:grid-cols-3">
                {[
                  ['Save Execution Progress', saveProgress, setSaveProgress],
                  ['Save Successful Data', saveSuccessData, setSaveSuccessData],
                  ['Save Failed Data', saveFailedData, setSaveFailedData],
                ].map(([lbl, checked, setter]) => (
                  <label key={lbl} className="flex items-center gap-2 rounded-lg border border-[var(--hairline)] bg-surface/50 px-3 py-2 cursor-pointer">
                    <input type="checkbox" checked={checked} onChange={(e) => setter(e.target.checked)} className="accent-cyan-400" />
                    <span className="text-[11px]">{lbl}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {tab === 'schedule' && (
            <div className="space-y-3.5">
              <label className="flex items-center justify-between rounded-xl border border-[var(--hairline)] bg-surface/50 p-3 cursor-pointer">
                <div>
                  <p className="font-medium">Enable Recurring Schedule</p>
                  <p className="text-[11px] text-muted-foreground">Converts trigger to a managed schedule and updates BullMQ scheduler safely</p>
                </div>
                <input
                  type="checkbox"
                  checked={scheduleEnabled}
                  onChange={(e) => setScheduleEnabled(e.target.checked)}
                  className="h-4 w-4 accent-cyan-400"
                />
              </label>

              {scheduleEnabled && (
                <div className="space-y-3 rounded-xl border border-[var(--hairline)] bg-surface/40 p-3.5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Frequency</label>
                      <Select value={preset} onChange={(e) => setPreset(e.target.value)}>
                        {PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Timezone</label>
                      <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                        {TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  {preset === 'hourly' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Minute Past the Hour (0–59)</label>
                      <Input type="number" min={0} max={59} value={minute} onChange={(e) => setMinute(e.target.value)} />
                    </div>
                  )}

                  {['daily', 'weekdays', 'weekly', 'monthly'].includes(preset) && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-muted-foreground">Run Time</label>
                        <Input type="time" value={timeStr} onChange={(e) => setTimeStr(e.target.value)} />
                      </div>
                      {preset === 'weekly' && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Day of Week</label>
                          <Select value={weekday} onChange={(e) => setWeekday(e.target.value)}>
                            <option value="0">Sunday</option>
                            <option value="1">Monday</option>
                            <option value="2">Tuesday</option>
                            <option value="3">Wednesday</option>
                            <option value="4">Thursday</option>
                            <option value="5">Friday</option>
                            <option value="6">Saturday</option>
                          </Select>
                        </div>
                      )}
                      {preset === 'monthly' && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Day of Month (1–28)</label>
                          <Input type="number" min={1} max={28} value={monthDay} onChange={(e) => setMonthDay(e.target.value)} />
                        </div>
                      )}
                    </div>
                  )}

                  {preset === 'custom' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">5-Field Cron Expression</label>
                      <Input value={customCron} onChange={(e) => setCustomCron(e.target.value)} placeholder="0 9 * * 1-5" className="font-mono" />
                    </div>
                  )}

                  <div className="flex items-center gap-2 rounded-lg border border-accent/25 bg-accent/5 px-3 py-2 text-[11px] text-accent">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span>{describeSchedule(effectiveCron, timezone)}</span>
                    <span className="ml-auto font-mono text-[10px] opacity-80">{effectiveCron}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'errors' && (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Dedicated Error Handler Workflow</label>
                <Select value={errorWorkflowId} onChange={(e) => setErrorWorkflowId(e.target.value)}>
                  <option value="">None (stop or notify via default alerts)</option>
                  {workflows
                    .filter((w) => w.id !== workflowId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.status})
                      </option>
                    ))}
                </Select>
              </div>
              <div className="rounded-xl border border-[var(--hairline)] bg-surface/50 p-3.5 text-[11px] text-muted-foreground space-y-1.5">
                <p className="font-medium text-foreground">Error Context Payload Passed on Failure</p>
                <p>When a live run fails permanently, the selected error workflow is triggered automatically with:</p>
                <pre className="rounded-md bg-background/80 p-2 font-mono text-[10px] text-foreground">
{`{
  "failedWorkflowId": "${workflowId || 'wf-id'}",
  "runId": "<execution-id>",
  "failedNodeId": "<node-id>",
  "errorMessage": "<failure reason>",
  "timestamp": "<ISO-8601>"
}`}
                </pre>
              </div>
            </div>
          )}

          {error && <p className="rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-300">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] px-5 py-3.5">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </div>
    </div>
  );
}
