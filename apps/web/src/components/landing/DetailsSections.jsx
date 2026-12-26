import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  Lock,
  Minus,
  Plug,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { useAppStore } from '@/stores/useAppStore';
import { DispersionBandsShader } from '@/components/ui/DispersionBandsShader';

const HOW_STEPS = [
  {
    num: '01',
    title: 'Describe the task',
    desc: 'Tell FlowPilot what needs to happen in plain English. Clarifications surface automatically when details are missing.',
  },
  {
    num: '02',
    title: 'Inspect & simulate',
    desc: 'Review every generated node and edge in the React Flow canvas, validate against JSON Schema, and simulate on isolated fixtures.',
  },
  {
    num: '03',
    title: 'Run with control',
    desc: 'Activate schedules or webhooks with durable BullMQ execution, SSE traces, AI failure diagnosis, and human approvals.',
  },
];

const COMPARISONS = [
  { other: 'Black-box agents with unpredictable outputs', ours: 'Schema-validated deterministic graphs' },
  { other: 'Hard-to-audit scripts and brittle cron jobs', ours: 'Versioned visual editor with simulation' },
  { other: 'No pause mechanism for sensitive writes', ours: 'Built-in approval policies & durable resume' },
  { other: 'Plaintext API keys scattered across repos', ours: 'AES-256-GCM vault with workspace RBAC' },
  { other: 'Blind retries when third-party APIs fail', ours: 'Node-level traces & AI failure diagnosis' },
];

const INTEGRATIONS = [
  { name: 'Gmail', category: 'Messaging', code: 'GM' },
  { name: 'GitHub', category: 'Engineering', code: 'GH' },
  { name: 'Google Sheets', category: 'Data', code: 'GS' },
  { name: 'Google Calendar', category: 'Schedule', code: 'GC' },
  { name: 'Notion', category: 'Knowledge', code: 'NT' },
  { name: 'Slack', category: 'Messaging', code: 'SL' },
  { name: 'Discord', category: 'Community', code: 'DC' },
  { name: 'Google Drive', category: 'Storage', code: 'GD' },
  { name: 'Webhooks', category: 'Trigger', code: 'WH' },
];

const FAQS = [
  {
    q: 'How is FlowPilot AI different from a general chatbot?',
    a: 'FlowPilot compiles your intent into a versioned, schema-validated workflow graph executed deterministically by BullMQ workers—so runs are reproducible, observable, and safe to approve.',
  },
  {
    q: 'Can I inspect and modify AI-generated workflows?',
    a: 'Yes. Every generated workflow opens directly inside the interactive React Flow visual editor where you can edit nodes, edges, JSON configs, validate, and run isolated simulations.',
  },
  {
    q: 'How are integration credentials protected?',
    a: 'Credentials are stored in MongoDB encrypted with AES-256-GCM on the backend and never exposed to the browser. Each connection also supports read-only or disabled access modes.',
  },
  {
    q: 'What happens when a risky action needs review?',
    a: 'Execution pauses durably at the approval checkpoint and appears in the Approval Center. Once reviewed, it resumes from that exact checkpoint without re-running completed nodes.',
  },
];

export function DetailsSections() {
  const [openFaq, setOpenFaq] = useState(0);
  const user = useAppStore((s) => s.user);

  return (
    <>
      {/* How It Works — horizontal stepped timeline */}
      <section id="how-it-works" className="border-t border-white/[0.07] py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-3xl text-center">
            <span className="verity-section-pill">How it works</span>
            <h2 className="mt-5 text-[34px] font-medium leading-[1.08] tracking-[-0.035em] text-white sm:text-[52px]">
              From idea to autopilot in minutes.
            </h2>
          </div>

          <div className="relative mt-16 grid gap-6 md:grid-cols-3">
            {HOW_STEPS.map((item) => (
              <div key={item.num} className="verity-card verity-card-hover flex flex-col rounded-2xl p-8">
                <div className="font-mono text-[42px] font-normal leading-none tracking-[-0.04em] text-[#21d2ed]/85">
                  {item.num}
                </div>
                <div className="my-6 h-px w-full bg-white/[0.08]" />
                <h3 className="text-[22px] font-medium tracking-[-0.025em] text-white">{item.title}</h3>
                <p className="mt-3 text-[15.5px] leading-[1.65] text-white/65">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Asymmetric Bento Capabilities Grid */}
      <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <span className="verity-section-pill">Built for teams</span>
          <h2 className="mt-5 text-[34px] font-medium leading-[1.08] tracking-[-0.035em] text-white sm:text-[52px]">
            Everything your team needs to automate.
          </h2>
        </div>

        <div className="mt-16 grid gap-5 lg:grid-cols-6">
          {/* Wide feature card */}
          <div className="verity-card verity-card-hover flex flex-col justify-between gap-6 rounded-3xl p-8 lg:col-span-4">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#21d2ed]">
                <Workflow className="h-5 w-5" />
              </span>
              <h3 className="mt-5 text-[24px] font-medium tracking-[-0.025em] text-white">
                Visual React Flow canvas
              </h3>
              <p className="mt-2.5 max-w-xl text-[15.5px] leading-[1.65] text-white/65">
                Inspect every port, branch, and JSON node config visually. Run schema validation and isolated simulations before going live.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#080a0c] p-4">
              {['trigger.schedule', 'github.list_issues', 'ai.summarize', 'control.approval'].map((node, i) => (
                <div key={node} className="flex items-center gap-2.5">
                  <span className="rounded-lg border border-white/[0.1] bg-[#12151a] px-3 py-2 font-mono text-[12px] text-white/85">
                    {node}
                  </span>
                  {i < 3 && <ArrowRight className="h-3.5 w-3.5 text-[#21d2ed]/75" />}
                </div>
              ))}
            </div>
          </div>

          {/* Narrow feature card */}
          <div className="verity-card verity-card-hover flex flex-col justify-between rounded-3xl p-8 lg:col-span-2">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#21d2ed]">
                <Sparkles className="h-5 w-5" />
              </span>
              <h3 className="mt-5 text-[22px] font-medium tracking-[-0.025em] text-white">
                NL synthesis
              </h3>
              <p className="mt-2.5 text-[15px] leading-[1.65] text-white/65">
                Multi-agent LangGraph planner compiles plain English into structured, versioned definitions.
              </p>
            </div>
            <div className="mt-6 font-mono text-[12px] text-[#21d2ed]">10+ specialized agents →</div>
          </div>

          {/* 3 equal cards row */}
          {[
            {
              icon: Plug,
              title: 'Encrypted integrations',
              desc: 'OAuth 2.0 connectors with AES-256-GCM credential vault and read-only / disabled access modes.',
            },
            {
              icon: Users,
              title: 'Shared workspaces & RBAC',
              desc: 'Isolate workflows, credentials, runs, and approvals per team workspace with strict roles.',
            },
            {
              icon: Lock,
              title: 'Hardened by default',
              desc: 'SSRF protection, safe JSON Logic expressions (no eval), and isolated Playwright contexts.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="verity-card verity-card-hover rounded-3xl p-7 lg:col-span-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#21d2ed]">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-[20px] font-medium tracking-[-0.02em] text-white">{feat.title}</h3>
                <p className="mt-2.5 text-[15px] leading-[1.65] text-white/65">{feat.desc}</p>
              </div>
            );
          })}

          {/* Full-width horizontal observability banner */}
          <div className="verity-card verity-card-hover grid gap-8 rounded-3xl p-8 lg:col-span-6 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#21d2ed]">
                <Activity className="h-5 w-5" />
              </span>
              <h3 className="mt-5 text-[24px] font-medium tracking-[-0.025em] text-white">
                Full execution visibility & AI diagnosis
              </h3>
              <p className="mt-2.5 max-w-xl text-[15.5px] leading-[1.65] text-white/65">
                Inspect node-by-node durations, outputs, and retries across every run. When an external API fails, trigger AI root-cause diagnosis in one click.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Node Traces', value: 'Live SSE' },
                { label: 'Retry Policy', value: 'Idempotent' },
                { label: 'Diagnostics', value: 'AI Assisted' },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-white/[0.08] bg-[#080a0c] p-4 text-center">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-white/45">{stat.label}</div>
                  <div className="mt-2 text-[15px] font-medium text-white">{stat.value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Comparison Table */}
      <section className="mx-auto max-w-5xl px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="verity-section-pill">Why FlowPilot</span>
          <h2 className="mt-5 text-[34px] font-medium leading-[1.08] tracking-[-0.035em] text-white sm:text-[48px]">
            Built for reliability, not just demos.
          </h2>
        </div>
        <div className="verity-card mt-14 overflow-hidden rounded-3xl">
          <div className="grid border-b border-white/[0.08] bg-white/[0.025] sm:grid-cols-2">
            <div className="px-7 py-5 font-mono text-[12px] uppercase tracking-[0.08em] text-white/50">
              Other Tools
            </div>
            <div className="border-t border-white/[0.08] px-7 py-5 font-mono text-[12px] uppercase tracking-[0.08em] text-[#21d2ed] sm:border-t-0 sm:border-l">
              FlowPilot AI
            </div>
          </div>
          {COMPARISONS.map((row) => (
            <div key={row.ours} className="grid border-b border-white/[0.07] last:border-b-0 sm:grid-cols-2">
              <div className="flex items-center gap-3.5 px-7 py-5 text-[15.5px] text-white/55">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.03]">
                  <Minus className="h-3.5 w-3.5" />
                </span>
                <span>{row.other}</span>
              </div>
              <div className="flex items-center gap-3.5 border-t border-white/[0.07] bg-[#21d2ed]/[0.025] px-7 py-5 text-[15.5px] font-medium text-white sm:border-t-0 sm:border-l">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#21d2ed]/35 bg-[#21d2ed]/15 text-[#21d2ed]">
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span>{row.ours}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Integrations Grid */}
      <section id="integrations" className="mx-auto max-w-5xl px-4 py-24 sm:px-6">
        <div className="text-center">
          <span className="verity-section-pill">Ecosystem</span>
          <h2 className="mt-5 text-[34px] font-medium leading-[1.08] tracking-[-0.035em] text-white sm:text-[48px]">
            Works with the tools you already use.
          </h2>
        </div>
        <div className="mt-14 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {INTEGRATIONS.map((item) => (
            <div
              key={item.name}
              className="verity-card verity-card-hover flex items-center gap-4 rounded-2xl p-5"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] font-mono text-[13px] font-medium text-[#21d2ed]">
                {item.code}
              </span>
              <div className="min-w-0">
                <div className="text-[16px] font-medium text-white">{item.name}</div>
                <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-white/45">
                  {item.category}
                </div>
              </div>
              <span className="ml-auto h-2 w-2 rounded-full bg-emerald-400/80" />
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="faq" className="mx-auto max-w-3xl px-4 py-24 sm:px-6">
        <div className="text-center">
          <span className="verity-section-pill">FAQ</span>
          <h2 className="mt-5 text-[34px] font-medium leading-[1.08] tracking-[-0.035em] text-white sm:text-[48px]">
            You have questions. We have answers.
          </h2>
        </div>
        <div className="mt-12 space-y-3">
          {FAQS.map((item, idx) => {
            const expanded = openFaq === idx;
            return (
              <div key={item.q} className="verity-card rounded-2xl transition-colors">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaq(expanded ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-[16px] font-medium text-white sm:text-[17px]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-white/50 transition-transform duration-200 ${
                      expanded ? 'rotate-180 text-[#21d2ed]' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <div className="border-t border-white/[0.07] px-6 py-5 text-[15.5px] leading-[1.68] text-white/68">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA Banner with exact Verity DispersionBands shader */}
      <section className="px-4 py-24 sm:px-6">
        <div className="verity-card relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[#080a0c] px-6 py-28 text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              WebkitMaskImage: 'radial-gradient(136% 32% at 50% 89.3%, rgba(0, 0, 0, 0) 60.64%, rgb(0, 0, 0) 100%)',
              maskImage: 'radial-gradient(136% 32% at 50% 89.3%, rgba(0, 0, 0, 0) 60.64%, rgb(0, 0, 0) 100%)',
            }}
          >
            <DispersionBandsShader
              seed={501}
              speed={0.25}
              ephemeralAmp={0}
              lensScale={10}
              lensSpacingX={0.4}
              lensSpacingY={0.01}
              lensRadius={0.1}
              dispersionStrength={0}
              edgeDisp={5}
            />
          </div>
          <div className="relative z-10">
            <span className="verity-section-pill">Get started</span>
            <h2 className="mx-auto mt-5 max-w-2xl text-[36px] font-medium leading-[1.06] tracking-[-0.035em] text-white sm:text-[56px]">
              The work doesn’t stop. Neither does FlowPilot.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[16.5px] leading-relaxed text-white/75 sm:text-[18px]">
              Launch your workspace, describe your first workflow, and deploy with confidence.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3.5">
              {user ? (
                <>
                  <Link
                    to="/dashboard"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-[12px] bg-white px-7 text-[15.5px] font-medium text-[#09090b] transition-colors hover:bg-white/90"
                  >
                    Open Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/editor/new"
                    className="inline-flex h-12 items-center justify-center rounded-[12px] border border-white/[0.14] bg-[#16191d]/90 px-7 text-[15.5px] font-medium text-white transition-colors hover:border-white/25 hover:bg-[#202429]"
                  >
                    Create Workflow
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to="/auth?mode=register"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-[12px] bg-white px-7 text-[15.5px] font-medium text-[#09090b] transition-colors hover:bg-white/90"
                  >
                    Create Workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/auth"
                    className="inline-flex h-12 items-center justify-center rounded-[12px] border border-white/[0.14] bg-[#16191d]/90 px-7 text-[15.5px] font-medium text-white transition-colors hover:border-white/25 hover:bg-[#202429]"
                  >
                    Sign In
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] bg-[#0a0c0f]">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <BrandMark />
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/60">
              Natural-language AI workflow automation built for deterministic execution, encrypted credentials, and human approval control.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 font-mono text-[11.5px] uppercase tracking-[0.06em] text-white/55">
              <ShieldCheck className="h-4 w-4 text-[#21d2ed]" />
              TiDB + MongoDB + BullMQ
            </div>
          </div>
          <div>
            <div className="verity-eyebrow mb-4 text-white/80">Platform</div>
            <ul className="space-y-3 text-[14.5px] text-white/60">
              <li><a href="#features" className="transition-colors hover:text-white">Features</a></li>
              <li><a href="#use-cases" className="transition-colors hover:text-white">Use Cases</a></li>
              <li><a href="#how-it-works" className="transition-colors hover:text-white">How It Works</a></li>
              <li><a href="#integrations" className="transition-colors hover:text-white">Integrations</a></li>
            </ul>
          </div>
          <div>
            <div className="verity-eyebrow mb-4 text-white/80">Workspace</div>
            <ul className="space-y-3 text-[14.5px] text-white/60">
              {user ? (
                <>
                  <li><Link to="/dashboard" className="transition-colors hover:text-white">Dashboard</Link></li>
                  <li><Link to="/workflows" className="transition-colors hover:text-white">My Workflows</Link></li>
                  <li><Link to="/integrations" className="transition-colors hover:text-white">Integrations</Link></li>
                  <li><Link to="/settings" className="transition-colors hover:text-white">Settings</Link></li>
                </>
              ) : (
                <>
                  <li><Link to="/auth" className="transition-colors hover:text-white">Sign In</Link></li>
                  <li><Link to="/auth?mode=register" className="transition-colors hover:text-white">Create Account</Link></li>
                  <li><Link to="/dashboard" className="transition-colors hover:text-white">Dashboard</Link></li>
                  <li><Link to="/templates" className="transition-colors hover:text-white">Templates</Link></li>
                </>
              )}
            </ul>
          </div>
        </div>
        <div className="border-t border-white/[0.07] py-6 text-center font-mono text-[12px] text-white/45">
          © 2026 FlowPilot AI. Built for deterministic automation.
        </div>
      </footer>
    </>
  );
}
