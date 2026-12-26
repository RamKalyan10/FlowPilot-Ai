import { Loader2 } from 'lucide-react';

export function CopilotTypingIndicator({ statusMessage }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[var(--hairline)] bg-background/60 px-3 py-2 text-xs text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
      <span>{statusMessage || 'Kernel is thinking...'}</span>
    </div>
  );
}
