import {
  History,
  Maximize2,
  Minimize2,
  Plus,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCopilotStore } from '@/stores/useCopilotStore';
import { cn } from '@/lib/utils';

const MODES = [
  { id: 'auto', label: 'Auto' },
  { id: 'build', label: 'Build' },
  { id: 'navigate', label: 'Navigate' },
  { id: 'help', label: 'Help' },
];

export function CopilotHeader({ currentPage, onNewSession }) {
  const {
    mode,
    setMode,
    isFullscreen,
    setFullscreen,
    showHistory,
    setShowHistory,
    showSettings,
    setShowSettings,
    setOpen,
  } = useCopilotStore();

  return (
    <header className="border-b px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent/30 bg-accent/15 text-accent">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-semibold tracking-tight text-foreground">
                Kernel
              </h2>
              <span className="rounded-full border border-[var(--hairline-strong)] bg-background/60 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                {currentPage || 'dashboard'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={onNewSession}
            title="New conversation"
            aria-label="New conversation"
            className="h-7 w-7"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={showHistory ? 'secondary' : 'ghost'}
            size="icon"
            onClick={() => setShowHistory(!showHistory)}
            title="Conversation history"
            aria-label="Conversation history"
            className="h-7 w-7"
          >
            <History className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={showSettings ? 'secondary' : 'ghost'}
            size="icon"
            onClick={() => setShowSettings(!showSettings)}
            title="Kernel & voice preferences"
            aria-label="Kernel preferences"
            className="h-7 w-7"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setFullscreen(!isFullscreen)}
            title={isFullscreen ? 'Exit full screen' : 'Full screen'}
            aria-label={isFullscreen ? 'Exit full screen' : 'Expand full screen'}
            className="hidden h-7 w-7 sm:inline-flex"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setOpen(false)}
            title="Close Kernel"
            aria-label="Close Kernel"
            className="h-7 w-7"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-1" role="tablist" aria-label="Kernel mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => setMode(m.id)}
            className={cn(
              'rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors',
              mode === m.id
                ? 'bg-accent/15 text-accent border border-accent/35'
                : 'text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground border border-transparent'
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
    </header>
  );
}
