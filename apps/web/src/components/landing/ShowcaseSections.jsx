import { useState } from 'react';
import { Check, Clock, GitBranch, Lock, Play, ShieldAlert, Sparkles, Webhook } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

const STACK_LOGOS = [
  { name: 'GitHub', tag: 'GH' },
  { name: 'Gmail', tag: 'GM' },
  { name: 'Slack', tag: 'SL' },
  { name: 'Notion', tag: 'NT' },
  { name: 'Google Sheets', tag: 'GS' },
  { name: 'Calendar', tag: 'GC' },
  { name: 'Discord', tag: 'DC' },
  { name: 'Google Drive', tag: 'GD' },
  { name: 'Webhooks', tag: 'WH' },
  { name: 'Playwright', tag: 'PW' },
];

const THREE_WAYS = [
  {
    eyebrow: '01 · Generate',
    title: 'Build workflows in minutes',
    body: 'Describe the outcome in plain English. Multi-agent LangGraph planning extracts intent, clarifies gaps, and emits deterministic JSON graphs.',
    preview: (
      <div className="rounded-xl border border-white/[0.08] bg-[#080a0c] p-4">
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2 text-[12px] text-white/75">
            <Sparkles className="h-3.5 w-3.5 text-[#21d2ed]" />
            <span className="font-mono uppercase tracking-[0.06em]">LangGraph Planner</span>
          </div>
          <span className="font-mono text-[11px] text-emerald-400">READY</span>
        </div>
        <div className="mt-3.5 space-y-2.5 text-[13px]">
          <div className="flex items-center gap-2.5 text-white/80">
            <Check className="h-4 w-4 shrink-0 text-emerald-400" /> Intent & triggers extracted
          </div>
          <div className="flex items-center gap-2.5 text-white/80">
            <Check className="h-4 w-4 shrink-0 text-emerald-400" /> 4 nodes synthesized
          </div>
          <div className="flex items-center gap-2.5 font-medium text-[#21d2ed]">
            <Check className="h-4 w-4 shrink-0" /> JSON Schema v1.0 valid
          </div>
        </div>
      </div>
    ),
  },
  {
    eyebrow: '02 · Connect',
    title: 'Connect every tool safely',
    body: 'Gmail, GitHub, Slack, Notion, Sheets, and signed webhooks—credentials are encrypted with AES-256-GCM and scoped per workspace.',
    preview: (
      <div className="rounded-xl border border-white/[0.08] bg-[#080a0c] p-4">
        <div className="mb-3 flex items-center justify-between text-[12px]">
          <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-[0.06em] text-white/60">
            <Lock className="h-3.5 w-3.5 text-[#21d2ed]" />
            Vault Active
          </span>
          <span className="font-mono text-[11px] text-white/45">6 linked</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {['GitHub', 'Slack', 'Gmail', 'Notion', 'Sheets', 'Webhook'].map((name) => (
            <div
              key={name}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#101216] py-2.5 text-[12px] font-medium text-white/80"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {name}
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    eyebrow: '03 · Execute',
    title: 'Run on durable autopilot',
    body: 'BullMQ workers execute with idempotency, retries, schedules, checkpoints, and human-in-the-loop pause/resume policies.',
    preview: (
      <div className="rounded-xl border border-white/[0.08] bg-[#080a0c] p-4">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[12px] text-white/80">run_8f21a4</span>
          <Badge variant="success" dot mono>Completed</Badge>
        </div>
        <div className="mt-4 flex items-end gap-1.5 h-12" aria-hidden="true">
          {[38, 62, 50, 84, 72, 95, 68, 88].map((h, i) => (
            <span
              key={i}
              className="flex-1 rounded-sm bg-[#21d2ed]/25 transition-all"
              style={{ height: `${h}%`, backgroundColor: i === 5 ? '#21d2ed' : undefined }}
            />
          ))}
        </div>
        <div className="mt-3.5 flex justify-between border-t border-white/[0.07] pt-3 font-mono text-[11.5px] text-white/55">
          <span>Retries: 0</span>
          <span className="text-white/85">1.58s total</span>
        </div>
      </div>
    ),
  },
];

const USE_CASES = [
  {
    id: 'recurring',
    label: 'Recurring digests',
    title: 'Scheduled engineering & ops reports',
    description:
      'Pull open GitHub issues or sheet updates on a cron schedule, summarize priorities with AI, and deliver clean digests straight to email or Slack—on time, every day.',
    icon: Clock,
    steps: [
      { type: 'trigger.schedule', note: 'Weekdays at 09:00 IST' },
      { type: 'github.list_issues', note: 'Fetch open repo issues' },
      { type: 'ai.summarize', note: 'Cluster blockers & priorities' },
      { type: 'gmail.send_email', note: 'Deliver approved team digest' },
    ],
    metric: '09:00 IST daily',
    badge: 'Checkpointed',
  },
  {
    id: 'triage',
    label: 'Webhook triage',
    title: 'Classify & route events automatically',
    description:
      'Verify incoming HMAC-signed webhooks, score urgency with deterministic AI classification, and route high-priority alerts to your incident channel instantly.',
    icon: Webhook,
    steps: [
      { type: 'trigger.webhook', note: 'Verify HMAC signature' },
      { type: 'ai.classify', note: 'Urgent / normal / low' },
      { type: 'logic.branch', note: 'Route by severity score' },
      { type: 'slack.send_message', note: 'Alert #incidents channel' },
    ],
    metric: 'HMAC verified',
    badge: 'SSRF protected',
  },
  {
    id: 'approvals',
    label: 'Guarded actions',
    title: 'Pause risky external writes for review',
    description:
      'Automatically halt outbound emails, repository updates, or bulk changes until a workspace owner approves or rejects right inside the Approval Center.',
    icon: ShieldAlert,
    steps: [
      { type: 'trigger.manual', note: 'Run from workspace' },
      { type: 'ai.draft', note: 'Prepare action payload' },
      { type: 'control.approval', note: 'Pause for human review' },
      { type: 'notion.create_page', note: 'Resume from checkpoint' },
    ],
    metric: 'RBAC enforced',
    badge: 'Durable resume',
  },
  {
    id: 'sync',
    label: 'Cross-app sync',
    title: 'Keep Notion, Sheets & Slack aligned',
    description:
      'Watch new spreadsheet rows, transform payloads with safe JSON Logic expressions, and publish structured updates across every workspace tool.',
    icon: GitBranch,
    steps: [
      { type: 'sheets.read_rows', note: 'Detect new entries' },
      { type: 'transform.map', note: 'Safe JSON Logic map' },
      { type: 'notion.create_page', note: 'Publish team record' },
      { type: 'discord.notify', note: 'Confirm completion' },
    ],
    metric: 'AES-256-GCM vault',
    badge: 'Versioned',
  },
];

export function ShowcaseSections() {
  const [activeTab, setActiveTab] = useState(USE_CASES[0].id);
  const current = USE_CASES.find((u) => u.id === activeTab) || USE_CASES[0];
  const ActiveIcon = current.icon;

  return (
    <>
      {/* Logo Marquee */}
      <section className="border-y border-white/[0.07] py-10">
        <p className="verity-eyebrow mb-6 text-center">Works with the tools your team already runs</p>
        <div className="relative mx-auto max-w-6xl overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
          <div className="animate-marquee flex w-max gap-6 pr-6">
            {[...STACK_LOGOS, ...STACK_LOGOS].map((item, i) => (
              <div
                key={`${item.name}-${i}`}
                className="inline-flex items-center gap-2.5 rounded-full border border-white/[0.07] bg-white/[0.02] px-4 py-2 whitespace-nowrap"
              >
                <span className="font-mono text-[10.5px] font-medium text-[#21d2ed]">{item.tag}</span>
                <span className="text-[14px] font-medium text-white/75">{item.name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Three ways FlowPilot runs your busywork */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-28 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <span className="verity-section-pill">What FlowPilot does</span>
          <h2 className="mt-5 text-[34px] font-medium leading-[1.08] tracking-[-0.035em] text-white sm:text-[52px]">
            Three ways FlowPilot runs your busywork.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[16px] leading-relaxed text-white/65 sm:text-[17.5px]">
            From plain-English prompt to durable production run—without duct tape or fragile scripts.
          </p>
        </div>

        <div className="mt-16 grid gap-6 lg:grid-cols-3">
          {THREE_WAYS.map((item) => (
            <article
              key={item.title}
              className="verity-card verity-card-hover flex flex-col justify-between gap-7 rounded-2xl p-7"
            >
              {item.preview}
              <div>
                <div className="verity-eyebrow text-[#21d2ed]">{item.eyebrow}</div>
                <h3 className="mt-2.5 text-[22px] font-medium tracking-[-0.025em] text-white">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-[15px] leading-[1.65] text-white/65">{item.body}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Interactive Use Cases Tabs */}
      <section id="use-cases" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <span className="verity-section-pill">Use cases</span>
          <h2 className="mt-5 text-[34px] font-medium leading-[1.08] tracking-[-0.035em] text-white sm:text-[52px]">
            One platform. Every workflow it touches.
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Automation use cases"
          className="mx-auto mt-10 flex w-fit max-w-full flex-wrap justify-center gap-1.5 rounded-full border border-white/[0.09] bg-[#0e1014] p-1.5"
        >
          {USE_CASES.map((u) => {
            const selected = u.id === activeTab;
            return (
              <button
                key={u.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(u.id)}
                className={`rounded-full px-5 py-2 text-[13.5px] font-medium transition-all ${
                  selected
                    ? 'bg-white text-[#09090b]'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {u.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          className="verity-card mt-8 grid gap-10 rounded-3xl p-7 sm:p-12 lg:grid-cols-[1.1fr_1fr] lg:items-center"
        >
          <div>
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#21d2ed]/30 bg-[#21d2ed]/10 text-[#21d2ed]">
              <ActiveIcon className="h-6 w-6" />
            </span>
            <h3 className="mt-6 text-[26px] font-medium leading-[1.15] tracking-[-0.03em] text-white sm:text-[34px]">
              {current.title}
            </h3>
            <p className="mt-4 max-w-xl text-[16px] leading-[1.68] text-white/70">
              {current.description}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#21d2ed]/25 bg-[#21d2ed]/10 px-3.5 py-1.5 font-mono text-[11.5px] uppercase tracking-[0.06em] text-[#21d2ed]">
                <Play className="h-3 w-3 fill-current" />
                {current.metric}
              </span>
              <span className="rounded-full border border-white/[0.1] bg-white/[0.03] px-3.5 py-1.5 font-mono text-[11.5px] uppercase tracking-[0.06em] text-white/65">
                {current.badge}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#080a0c] p-6">
            <div className="verity-eyebrow mb-5">Validated Node Pipeline</div>
            <div className="relative space-y-3">
              <span
                aria-hidden="true"
                className="absolute left-[19px] top-5 bottom-5 w-px bg-gradient-to-b from-[#21d2ed]/50 via-white/15 to-emerald-400/50"
              />
              {current.steps.map((step, idx) => (
                <div
                  key={step.type}
                  className="relative flex items-center gap-4 rounded-xl border border-white/[0.08] bg-[#101216] px-4 py-3.5"
                >
                  <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#21d2ed]/30 bg-[#0b181c] font-mono text-[11px] font-medium text-[#21d2ed]">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono text-[13px] font-medium text-white">{step.type}</div>
                    <div className="text-[12.5px] text-white/50">{step.note}</div>
                  </div>
                  <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
