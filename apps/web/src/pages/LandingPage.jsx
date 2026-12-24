import { Link } from 'react-router-dom';
import { Sparkles, ShieldCheck, Workflow, PlayCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-2 font-semibold">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              FP
            </span>
            FlowPilot AI
          </div>
          <div className="flex items-center gap-3">
            <Link to="/auth">
              <Button variant="ghost" size="sm">Log in</Button>
            </Link>
            <Link to="/auth?mode=register">
              <Button size="sm">Get Started</Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-20 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
          Describe → Generate → Validate → Customize → Simulate → Execute
        </div>
        <h1 className="mt-6 text-4xl font-bold tracking-tight sm:text-5xl">
          Deterministic AI Workflow Automation
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base text-muted-foreground">
          Describe repetitive tasks in plain English. FlowPilot’s multi-agent LangGraph planner generates
          schema-validated workflows you can inspect visually, simulate safely, and execute with approval policies.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/auth?mode=register">
            <Button size="lg">Start Building</Button>
          </Link>
          <Link to="/auth">
            <Button variant="outline" size="lg">Sign In</Button>
          </Link>
        </div>

        <div className="mt-20 grid gap-6 text-left sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border bg-card p-5">
            <Sparkles className="h-5 w-5 text-primary" />
            <h3 className="mt-3 font-semibold">NL Workflow Synthesis</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Multi-agent intent analysis, clarification, planning, and schema-validated JSON generation.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <Workflow className="h-5 w-5 text-primary" />
            <h3 className="mt-3 font-semibold">Visual Flow Editor</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Inspect, customize, and version every node and edge in an interactive React Flow canvas.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <PlayCircle className="h-5 w-5 text-primary" />
            <h3 className="mt-3 font-semibold">BullMQ Execution Engine</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Deterministic execution with checkpoints, retries, schedules, and real-time SSE traces.
            </p>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h3 className="mt-3 font-semibold">Approval Policies</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Pause risky external writes for human review and resume durably from checkpoints.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
