import { Sparkles } from 'lucide-react';
import { getContextualStarterPrompts } from '@/features/copilot/copilotFormatters';

export function SuggestedPrompts({ currentPage, onSelect }) {
  const prompts = getContextualStarterPrompts(currentPage);

  return (
    <div className="space-y-3 py-4">
      <div className="rounded-xl border border-[var(--hairline)] bg-background/50 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <Sparkles className="h-3.5 w-3.5 text-accent" />
          <span>Ask or speak naturally</span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          I can build and edit workflows, navigate FlowPilot, check integrations, and diagnose failed executions.
        </p>
      </div>

      <div>
        <div className="verity-eyebrow mb-2 px-0.5 text-[10px]">Suggested for this page</div>
        <div className="grid gap-1.5">
          {prompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelect(prompt)}
              className="rounded-xl border border-[var(--hairline)] bg-background/60 px-3 py-2 text-left text-xs text-foreground-secondary transition-colors hover:border-accent/40 hover:bg-foreground/[0.04] hover:text-foreground"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
