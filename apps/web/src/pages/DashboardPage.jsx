import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Layers,
  Mic,
  MicOff,
  PlayCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  Workflow,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '@/services/apiClient';
import { useAppStore } from '@/stores/useAppStore';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const QUICK_EXAMPLES = [
  'Summarize GitHub issues daily',
  'Add form responses to Google Sheets',
  'Notify team on Slack',
];

function formatRelativeTime(iso) {
  if (!iso) return 'recently';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(Math.floor(diffMs / 60000), 0);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function MiniSparkline({ points = '0,22 14,19 28,20 42,13 56,15 70,5', colorClass = 'text-accent' }) {
  return (
    <svg viewBox="0 0 74 28" className={`h-7 w-16 shrink-0 ${colorClass}`} fill="none" aria-hidden="true">
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ExecutionDonut({ total = 0, completed = 0, failed = 0 }) {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = total > 0 ? total : 1;
  const completedFrac = completed / safeTotal;
  const failedFrac = failed / safeTotal;

  const completedLen = completedFrac * circumference;
  const failedLen = failedFrac * circumference;
  const completedPct = total > 0 ? ((completed / total) * 100).toFixed(1) : '0.0';
  const failedPct = total > 0 ? ((failed / total) * 100).toFixed(1) : '0.0';

  return (
    <div className="flex flex-wrap items-center justify-around gap-5 py-2">
      <div className="relative flex h-32 w-32 items-center justify-center">
        <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90" role="img" aria-label="Execution overview ring chart">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="hsl(var(--secondary))"
            strokeWidth="12"
          />
          {total > 0 && completed > 0 && (
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="hsl(var(--accent))"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${completedLen} ${circumference}`}
              strokeDashoffset="0"
            />
          )}
          {total > 0 && failed > 0 && (
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="hsl(var(--destructive))"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${failedLen} ${circumference}`}
              strokeDashoffset={-completedLen}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-semibold tracking-[-0.03em] tabular-nums">{total}</span>
          <span className="text-[11px] text-muted-foreground">Total Runs</span>
        </div>
      </div>

      <div className="min-w-[160px] space-y-3.5 text-sm">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2 text-foreground-secondary">
            <span className="h-2.5 w-2.5 rounded-full bg-accent" />
            Completed
          </span>
          <span className="font-mono text-xs tabular-nums text-foreground">
            {completed} <span className="text-muted-foreground">({completedPct}%)</span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2 text-foreground-secondary">
            <span className="h-2.5 w-2.5 rounded-full bg-destructive" />
            Failed
          </span>
          <span className="font-mono text-xs tabular-nums text-foreground">
            {failed} <span className="text-muted-foreground">({failedPct}%)</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const navigate = useNavigate();
  const [heroPrompt, setHeroPrompt] = useState('');

  const speech = useSpeechRecognition({ lang: 'en-IN' });

  useEffect(() => {
    if (speech.transcript) {
      setHeroPrompt(speech.transcript);
    }
  }, [speech.transcript]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-metrics', workspaceId],
    queryFn: () => apiRequest('/dashboard/metrics'),
    enabled: Boolean(workspaceId),
  });

  const metrics = data?.metrics;

  function handleGenerateSubmit(e) {
    e.preventDefault();
    const cleaned = heroPrompt.trim();
    if (!cleaned) {
      navigate('/generate');
      return;
    }
    navigate(`/generate?prompt=${encodeURIComponent(cleaned)}`);
  }

  const stats = [
    {
      label: 'Total Workflows',
      value: isLoading ? '—' : metrics?.totalWorkflows ?? 0,
      sub: `${metrics?.activeWorkflows ?? 0} active`,
      icon: Workflow,
      sparkPoints: '0,23 16,20 30,21 44,14 58,15 72,5',
      tone: 'accent',
    },
    {
      label: 'Runs (30D)',
      value: isLoading ? '—' : metrics?.totalRuns ?? 0,
      sub: `${metrics?.failedRuns ?? 0} failed in 30d`,
      icon: Layers,
      sparkPoints: '0,24 14,18 28,21 42,12 56,14 72,4',
      tone: 'accent',
    },
    {
      label: 'Success Rate',
      value: isLoading
        ? '—'
        : metrics?.successRate !== null && metrics?.successRate !== undefined
          ? `${metrics.successRate}%`
          : 'No runs',
      sub: `Avg ${metrics?.avgDurationMs ? `${metrics.avgDurationMs}ms` : 'N/A'}`,
      icon: ShieldCheck,
      sparkPoints: '0,22 15,20 30,17 45,16 58,9 72,6',
      tone: 'accent',
    },
    {
      label: 'Pending Approvals',
      value: isLoading ? '—' : metrics?.pendingApprovals ?? 0,
      sub: (metrics?.pendingApprovals ?? 0) > 0 ? 'Requires your review' : 'Review queue clear',
      to: '/approvals',
      icon: Clock,
      sparkPoints: '0,23 15,21 29,18 44,14 59,10 72,4',
      tone: 'warning',
    },
  ];

  const recentWorkflows = metrics?.recentWorkflows || [];
  const recentRuns = metrics?.recentRuns || [];

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error.message}
        </div>
      )}

      {/* TOP ROW: AI Command Center Hero + Recent Workflows */}
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        {/* Hero Card */}
        <section className="fp-hero-surface relative overflow-hidden rounded-2xl p-5 sm:p-6">
          {/* Decorative Cosmic Cyan Horizon Arc matching reference theme */}
          <svg
            viewBox="0 0 420 180"
            className="pointer-events-none absolute -right-8 -top-6 h-48 w-96 opacity-75"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="fp-arc-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="hsl(var(--accent))" stopOpacity="0" />
                <stop offset="45%" stopColor="hsl(var(--accent))" stopOpacity="0.65" />
                <stop offset="100%" stopColor="hsl(var(--accent))" stopOpacity="0.95" />
              </linearGradient>
            </defs>
            <path d="M 40 165 Q 230 35 420 28" stroke="url(#fp-arc-grad)" strokeWidth="2.5" />
          </svg>

          <div className="relative z-10 flex h-full flex-col justify-between gap-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
                <Sparkles className="h-3 w-3" />
                Command Center
              </span>

              <h1 className="mt-3 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
                Automate your work with <span className="text-accent">AI</span>
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Turn natural language into reliable, executable workflows. Describe what you want to automate and let FlowPilot build it for you.
              </p>
            </div>

            <div className="space-y-3">
              <form
                onSubmit={handleGenerateSubmit}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-accent/30 bg-background/80 p-1.5 shadow-[0_0_24px_-10px_hsl(var(--accent)/0.45)] focus-within:border-accent sm:flex-nowrap"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5">
                  <Sparkles className="h-4 w-4 shrink-0 text-accent" />
                  <input
                    type="text"
                    aria-label="Describe the workflow you want to automate"
                    value={speech.listening ? speech.interimTranscript || heroPrompt : heroPrompt}
                    onChange={(e) => setHeroPrompt(e.target.value)}
                    placeholder="Describe the workflow you want to automate..."
                    className="h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  {speech.supported && (
                    <button
                      type="button"
                      onClick={() => (speech.listening ? speech.stopListening() : speech.startListening())}
                      aria-label={speech.listening ? 'Stop voice input' : 'Speak workflow prompt'}
                      title={speech.listening ? 'Stop listening' : 'Voice prompt'}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                        speech.listening
                          ? 'border-red-500/40 bg-red-500/15 text-red-400 animate-pulse'
                          : 'border-[var(--hairline)] bg-surface text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {speech.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </button>
                  )}
                  <Button
                    type="submit"
                    className="h-9 gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-accent-foreground hover:bg-accent/90"
                  >
                    Generate Workflow
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted-foreground">
                <span>Try an example:</span>
                {QUICK_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setHeroPrompt(ex)}
                    className="rounded-lg border border-[var(--hairline)] bg-surface/75 px-2.5 py-1 text-foreground-secondary transition-colors hover:border-accent/40 hover:text-foreground"
                  >
                    {ex}
                  </button>
                ))}
                <Link
                  to="/templates"
                  className="rounded-lg border border-accent/25 bg-accent/5 px-2.5 py-1 text-accent transition-colors hover:bg-accent/15"
                >
                  More examples
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Recent Workflows Card */}
        <Card className="flex flex-col justify-between overflow-hidden rounded-2xl">
          <CardHeader className="flex flex-row items-center justify-between border-b pb-3.5">
            <div>
              <CardTitle className="text-base">Recent Workflows</CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">Your recently updated workflows</p>
            </div>
            <Link to="/workflows" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="flex-1 p-3">
            {recentWorkflows.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <Workflow className="h-6 w-6 text-muted-foreground opacity-60" />
                <p className="mt-2.5 text-sm font-medium">No workflows yet</p>
                <p className="mt-1 text-xs text-muted-foreground">Generate one with AI or build from scratch.</p>
                <Link to="/editor/new" className="mt-3">
                  <Button size="sm" variant="outline" pill className="gap-1 text-xs">
                    <Plus className="h-3.5 w-3.5" />
                    New Workflow
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {recentWorkflows.map((wf) => (
                  <Link
                    key={wf.id}
                    to={`/editor/${wf.id}`}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-background/60 px-3.5 py-2.5 transition-colors hover:border-accent/35 hover:bg-surface-elevated"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent/10 text-accent">
                        <Workflow className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-foreground group-hover:text-accent">
                          {wf.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Updated {formatRelativeTime(wf.updated_at)}
                        </div>
                      </div>
                    </div>
                    <Badge
                      mono
                      variant={wf.status === 'active' ? 'success' : wf.status === 'paused' ? 'warning' : 'secondary'}
                    >
                      {wf.status}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* MIDDLE ROW: 4 KPI Cards with Mini Sparklines */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          const isWarning = stat.tone === 'warning';
          return (
            <Card key={stat.label} hover className="rounded-2xl p-4">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                    isWarning
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                      : 'border-accent/25 bg-accent/10 text-accent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="text-xs font-medium text-foreground-secondary">{stat.label}</span>
              </div>

              <div className="mt-3 flex items-end justify-between gap-2">
                <div>
                  <div className="text-2xl font-semibold leading-none tracking-[-0.03em] tabular-nums">
                    {stat.value}
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground">
                    {stat.to ? (
                      <Link to={stat.to} className="inline-flex items-center gap-1 text-accent hover:underline">
                        {stat.sub}
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    ) : (
                      <span className={isWarning ? 'text-muted-foreground' : 'text-emerald-400'}>{stat.sub}</span>
                    )}
                  </div>
                </div>
                <MiniSparkline
                  points={stat.sparkPoints}
                  colorClass={isWarning ? 'text-amber-400' : 'text-accent'}
                />
              </div>
            </Card>
          );
        })}
      </div>

      {/* BOTTOM ROW: Recent Executions + Execution Overview Donut */}
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <Card className="overflow-hidden rounded-2xl">
          <CardHeader className="flex flex-row items-center justify-between border-b pb-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
                <PlayCircle className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-base">Recent Executions</CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">Latest runs across this workspace</p>
              </div>
            </div>
            <Link to="/executions" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {recentRuns.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--hairline)] bg-foreground/[0.04] text-muted-foreground">
                  <Activity className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-medium text-foreground">No executions recorded yet</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Run a workflow in test or live mode to inspect its timeline here.
                </p>
              </div>
            ) : (
              <div className="divide-y">
                {recentRuns.slice(0, 5).map((run) => (
                  <div
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-foreground/[0.025]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                          run.status === 'completed'
                            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                            : run.status === 'failed'
                              ? 'border-red-500/25 bg-red-500/10 text-red-400'
                              : 'border-accent/25 bg-accent/10 text-accent'
                        }`}
                      >
                        {run.status === 'failed' ? (
                          <XCircle className="h-4 w-4" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={`/executions?runId=${run.id}`}
                          className="block truncate font-medium text-foreground hover:text-accent"
                        >
                          {run.workflow_name || run.workflow_id}
                        </Link>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                          <span>trigger: {run.trigger_type?.replace('trigger.', '') || 'manual'}</span>
                          <span>·</span>
                          <span>{run.execution_mode}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {run.duration_ms != null ? `${run.duration_ms}ms` : '—'}
                      </span>
                      <Badge
                        dot
                        mono
                        variant={
                          run.status === 'completed'
                            ? 'success'
                            : run.status === 'failed'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {run.status.replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden rounded-2xl">
          <CardHeader className="border-b pb-3.5">
            <CardTitle className="text-base">Execution Overview (30D)</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">Completion vs failure ratio across recent runs</p>
          </CardHeader>
          <CardContent className="p-5">
            <ExecutionDonut
              total={metrics?.totalRuns ?? 0}
              completed={metrics?.completedRuns ?? 0}
              failed={metrics?.failedRuns ?? 0}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
