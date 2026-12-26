import { Wrench, CheckCircle2, AlertCircle } from 'lucide-react';

export function ToolExecutionStatus({ toolResults = [] }) {
  if (!toolResults || toolResults.length === 0) return null;

  return (
    <div className="mt-2 space-y-1">
      {toolResults.map((t, idx) => (
        <div
          key={`${t.toolName}-${idx}`}
          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--hairline)] bg-background/50 px-2.5 py-1.5 font-mono text-[10.5px]"
        >
          <span className="flex items-center gap-1.5 truncate text-muted-foreground">
            <Wrench className="h-3 w-3 text-accent" />
            <span>{t.toolName}</span>
          </span>
          {t.error ? (
            <span className="inline-flex items-center gap-1 text-red-400">
              <AlertCircle className="h-3 w-3" />
              error
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <CheckCircle2 className="h-3 w-3" />
              ok
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
