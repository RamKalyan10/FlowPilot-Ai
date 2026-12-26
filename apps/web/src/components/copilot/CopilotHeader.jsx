import {
  History,
  Maximize2,
  Minimize2,
  Plus,
  Settings2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCopilotStore } from '@/stores/useCopilotStore';

export function CopilotHeader({ currentPage, onNewSession }) {
  const {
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
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/30 bg-accent/10">
            <img src="/kernel-logo.png" alt="Kernel" className="h-6 w-6 object-contain" />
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
    </header>
  );
}
