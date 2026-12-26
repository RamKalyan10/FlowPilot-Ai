import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '@/stores/useAppStore';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  GitBranch,
  LayoutDashboard,
  Mail,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
} from 'lucide-react';
import { AmbientGradientBackdrop } from '@/components/ui/AmbientGradientBackdrop';
import { Badge } from '@/components/ui/badge';

const STUDIO_TABS = [
  { id: 'graph', label: 'Execution Graph', icon: Workflow },
  { id: 'planner', label: 'AI Planner', icon: Sparkles },
  { id: 'trace', label: 'Live Trace', icon: Terminal },
];

const PREVIEW_STEPS = [
  { id: 'trigger-1', type: 'trigger.schedule', label: 'Daily 09:00 IST', detail: 'Cron · weekday', status: 'completed', duration: '12ms', icon: Clock },
  { id: 'github-1', type: 'github.list_issues', label: 'Fetch Open Issues', detail: 'owner/repo · 14 items', status: 'completed', duration: '428ms', icon: GitBranch },
  { id: 'ai-1', type: 'ai.summarize', label: 'LangGraph Digest', detail: '3 priority blockers', status: 'completed', duration: '1.14s', icon: Sparkles },
  { id: 'gmail-1', type: 'gmail.send_email', label: 'Approval Gate', detail: 'Paused · awaiting review', status: 'pending', duration: 'waiting', icon: Mail },
];

const TRACE_LOGS = [
  { ts: '09:00:00.014', node: 'trigger-1', level: 'INFO', msg: 'Scheduled run enqueued via BullMQ (idempotency ok)' },
  { ts: '09:00:00.442', node: 'github-1', level: 'OK', msg: 'Fetched 14 open issues from GitHub API (200)' },
  { ts: '09:00:01.584', node: 'ai-1', level: 'OK', msg: 'Synthesized executive digest — schema v1.0 valid' },
  { ts: '09:00:01.591', node: 'gmail-1', level: 'WAIT', msg: 'External write intercepted by workspace approval policy' },
];

export function HeroSection() {
  const [studioTab, setStudioTab] = useState('graph');
  const user = useAppStore((s) => s.user);
  const startTarget = user ? '/dashboard' : '/auth?mode=register';

  return (
    <>
      {/* Exact Verity full-viewport hero with live DispersionBands WebGL2 shader */}
      <section className="relative flex min-h-screen flex-col items-center justify-start overflow-hidden bg-[#080a0c] px-4 pt-36 pb-24 sm:pt-44 lg:pt-48">
        <AmbientGradientBackdrop variant="hero" />

        <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center text-center">
          <Link
            to={startTarget}
            className="animate-fade-up inline-flex items-center gap-2.5 rounded-full border border-white/[0.14] bg-white/[0.04] py-1.5 pl-1.5 pr-4 text-[13.5px] text-white/90 transition-colors hover:border-white/25 hover:bg-white/[0.07]"
          >
            <span className="rounded-full bg-[#21d2ed] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[#050608]">
              NEW
            </span>
            <span>Agent Workflows Are Now Available</span>
            <ArrowRight className="h-3.5 w-3.5 text-white/75" />
          </Link>

          <h1 className="animate-fade-up mt-8 max-w-4xl text-[44px] font-medium leading-[1.04] tracking-[-0.04em] text-white sm:text-[66px] lg:text-[78px]">
            Deterministic AI Workflow Automation
          </h1>

          <p className="animate-fade-up mt-6 max-w-2xl text-[17px] leading-[1.6] text-white/78 sm:text-[20px]">
            Describe repetitive tasks in plain English. FlowPilot builds, validates, simulates, and runs your AI workflows without limits.
          </p>

          <div className="animate-fade-up mt-10 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to={startTarget}
              className="inline-flex h-12 items-center justify-center rounded-[12px] bg-white px-7 text-[15.5px] font-medium text-[#09090b] transition-colors hover:bg-white/90"
            >
              Start Building
            </Link>
            <a
              href="#studio-preview"
              className="inline-flex h-12 items-center justify-center rounded-[12px] border border-white/[0.14] bg-[#16191d]/90 px-7 text-[15.5px] font-medium text-white transition-colors hover:border-white/25 hover:bg-[#202429]"
            >
              See how it works
            </a>
          </div>
        </div>
      </section>

      {/* Interactive Product Studio Showcase */}
      <section id="studio-preview" className="relative bg-transparent px-4 pt-10 pb-24 sm:px-6">
        <div className="relative mx-auto max-w-6xl">
          <div aria-hidden="true" className="verity-glow-line mx-auto h-px w-2/3" />

          <div className="verity-card overflow-hidden rounded-2xl shadow-[0_32px_96px_-24px_rgba(0,0,0,0.85)]">
            {/* Window Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0c0e12] px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                </div>
                <span className="font-mono text-[12px] text-white/60">
                  flowpilot / daily-github-digest · v3
                </span>
              </div>

              <div role="tablist" aria-label="Studio preview views" className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-black/40 p-1">
                {STUDIO_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = studioTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setStudioTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                        active
                          ? 'bg-white/[0.1] text-white'
                          : 'text-white/55 hover:text-white/85'
                      }`}
                    >
                      <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#21d2ed]' : ''}`} />
                      <span className="hidden sm:inline">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <Badge variant="default" dot mono className="hidden md:inline-flex">
                Validated · Schema v1.0
              </Badge>
            </div>

            {/* Studio Body */}
            <div className="grid lg:grid-cols-[210px_1fr_290px]">
              {/* Mini Sidebar Rail */}
              <div className="hidden border-r border-white/[0.07] bg-[#0a0c0f] p-4 lg:flex lg:flex-col lg:justify-between">
                <div className="space-y-1">
                  <div className="verity-eyebrow mb-2.5 px-2 text-[10.5px]">Workspace</div>
                  {[
                    { label: 'Overview', icon: LayoutDashboard, active: false },
                    { label: 'AI Generator', icon: Sparkles, active: studioTab === 'planner' },
                    { label: 'Workflows', icon: Workflow, active: studioTab === 'graph' },
                    { label: 'Executions', icon: Activity, active: studioTab === 'trace' },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] ${
                          item.active ? 'bg-white/[0.07] text-white' : 'text-white/50'
                        }`}
                      >
                        <Icon className={`h-3.5 w-3.5 ${item.active ? 'text-[#21d2ed]' : ''}`} />
                        {item.label}
                      </div>
                    );
                  })}
                </div>
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Vault encrypted
                  </div>
                  <p className="mt-1 font-mono text-[10.5px] text-white/45">AES-256-GCM active</p>
                </div>
              </div>

              {/* Center Interactive Stage */}
              <div className="min-h-[310px] bg-[#080a0c] p-5 sm:p-7">
                {studioTab === 'graph' && (
                  <div className="flex h-full flex-col justify-center">
                    <div className="mb-5 flex items-center justify-between">
                      <div>
                        <div className="text-[15px] font-medium text-white">Daily GitHub Issue Digest</div>
                        <div className="mt-0.5 text-[13px] text-white/50">Triggered weekdays at 09:00 IST</div>
                      </div>
                      <span className="font-mono text-[11.5px] text-[#21d2ed]">4 nodes · 3 edges</span>
                    </div>
                    <div className="grid gap-3.5 sm:grid-cols-2">
                      {PREVIEW_STEPS.map((step, idx) => {
                        const Icon = step.icon;
                        const waiting = step.status === 'pending';
                        return (
                          <div
                            key={step.id}
                            className={`rounded-xl border p-4 transition-colors ${
                              waiting
                                ? 'border-amber-500/40 bg-amber-500/[0.05]'
                                : 'border-white/[0.09] bg-[#101216] hover:border-white/[0.16]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.09] bg-white/[0.04]">
                                <Icon className={`h-4 w-4 ${waiting ? 'text-amber-400' : 'text-[#21d2ed]'}`} />
                              </span>
                              <span className="font-mono text-[11px] text-white/45">
                                0{idx + 1} · {step.duration}
                              </span>
                            </div>
                            <div className="mt-3.5 text-[15px] font-medium text-white">{step.label}</div>
                            <div className="mt-1 text-[13px] text-white/55">{step.detail}</div>
                            <div className="mt-2 font-mono text-[11px] text-white/40">{step.type}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {studioTab === 'planner' && (
                  <div className="space-y-5">
                    <div>
                      <div className="verity-eyebrow mb-2 text-[#21d2ed]">Natural Language Input</div>
                      <div className="rounded-xl border border-[#21d2ed]/30 bg-[#21d2ed]/[0.04] p-4 text-[15px] leading-relaxed text-white/90">
                        “Every weekday at 9am IST, fetch open GitHub issues in owner/repo, summarize blockers with AI, and draft an email report for approval.”
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {[
                        { stage: '01 · Intent', label: 'Daily scheduled digest', ok: true },
                        { stage: '02 · Security', label: 'Approval gate added', ok: true },
                        { stage: '03 · Schema', label: 'JSON v1.0 verified', ok: true },
                      ].map((item) => (
                        <div key={item.stage} className="rounded-xl border border-white/[0.08] bg-[#101216] p-4">
                          <div className="font-mono text-[11px] text-white/45">{item.stage}</div>
                          <div className="mt-2 flex items-center gap-2 text-[14px] font-medium text-white">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                            {item.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {studioTab === 'trace' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between pb-1">
                      <span className="text-[15px] font-medium text-white">Run ID: run_8f21a4</span>
                      <Badge variant="warning" dot mono>Waiting Approval</Badge>
                    </div>
                    <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0b0d10]">
                      {TRACE_LOGS.map((log) => (
                        <div key={log.ts} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                          <span className="shrink-0 font-mono text-[11px] text-white/40">{log.ts}</span>
                          <span
                            className={`w-fit shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                              log.level === 'OK'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : log.level === 'WAIT'
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-white/10 text-white/70'
                            }`}
                          >
                            {log.level}
                          </span>
                          <span className="text-[13px] text-white/80">{log.msg}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Checks Panel */}
              <div className="flex flex-col justify-between gap-5 border-t border-white/[0.07] bg-[#0a0c0f] p-5 lg:border-t-0 lg:border-l">
                <div className="space-y-4">
                  <div className="verity-eyebrow">Policy & Health</div>
                  <div className="space-y-3 text-[13px]">
                    <div className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
                      <span className="text-white/65">Schema check</span>
                      <span className="font-mono text-[11.5px] text-emerald-400">PASS</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
                      <span className="text-white/65">SSRF guard</span>
                      <span className="font-mono text-[11.5px] text-emerald-400">PASS</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-amber-500/25 bg-amber-500/[0.05] px-3 py-2.5">
                      <span className="text-white/85">Approval policy</span>
                      <span className="font-mono text-[11.5px] text-amber-400">WAITING</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#101216] p-4">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-white/45">Estimated Run</div>
                  <div className="mt-1.5 text-2xl font-medium tracking-[-0.03em] text-white tabular-nums">1.58s</div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div className="h-full w-3/4 rounded-full bg-[#21d2ed]" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
