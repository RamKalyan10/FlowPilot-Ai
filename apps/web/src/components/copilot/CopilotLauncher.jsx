import { useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useCopilotStore } from '@/stores/useCopilotStore';
import { cn } from '@/lib/utils';

export function CopilotLauncher() {
  const { isOpen, toggleOpen, isStreaming, unreadCount } = useCopilotStore();

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        const tag = e.target?.tagName?.toLowerCase();
        const isEditable =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          Boolean(e.target?.isContentEditable);
        if (isEditable) return;
        e.preventDefault();
        toggleOpen();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleOpen]);

  return (
    <button
      type="button"
      onClick={toggleOpen}
      aria-label={isOpen ? 'Close Kernel' : 'Open Kernel'}
      aria-expanded={isOpen}
      data-testid="copilot-launcher"
      className={cn(
        'fixed right-5 bottom-5 z-40 inline-flex h-12 items-center gap-2.5 rounded-full border px-4 text-sm font-medium shadow-lg backdrop-blur-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isOpen
          ? 'border-[var(--hairline-strong)] bg-surface text-foreground hover:bg-surface-elevated'
          : 'border-accent/40 bg-surface/95 text-foreground hover:border-accent hover:shadow-[0_0_24px_-6px_hsl(var(--accent)/0.55)]'
      )}
    >
      <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-accent/15 text-accent">
        {isOpen ? <X className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
        {isStreaming && !isOpen && (
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent animate-pulse" />
        )}
      </span>
      <span className="hidden sm:inline">Kernel</span>
      {!isOpen && (
        <kbd className="hidden rounded border border-[var(--hairline-strong)] bg-background/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground md:inline">
          Ctrl+K
        </kbd>
      )}
      {!isOpen && unreadCount > 0 && (
        <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-accent-foreground">
          {unreadCount}
        </span>
      )}
    </button>
  );
}
