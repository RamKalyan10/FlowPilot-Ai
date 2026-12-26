import { useEffect } from 'react';
import { X } from 'lucide-react';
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
      title={isOpen ? 'Close Kernel' : 'Open Kernel (Ctrl+K)'}
      aria-label={isOpen ? 'Close Kernel' : 'Open Kernel'}
      aria-expanded={isOpen}
      data-testid="copilot-launcher"
      className={cn(
        'fixed right-10 bottom-6 z-40 inline-flex items-center justify-center rounded-full transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isOpen
          ? 'h-11 w-11 border border-[var(--hairline-strong)] bg-surface/95 text-foreground shadow-lg backdrop-blur-md hover:bg-surface-elevated'
          : 'group flex-col bg-transparent p-1 hover:scale-110'
      )}
    >
      {isOpen ? (
        <X className="h-4 w-4" />
      ) : (
        <span className="relative flex flex-col items-center">
          <img
            src="/kernel-logo.png"
            alt="Kernel"
            className="fp-levitate h-[72px] w-[72px] object-contain drop-shadow-[0_10px_20px_hsl(var(--accent)/0.45)]"
          />
          <span
            aria-hidden="true"
            className="fp-levitate-shadow mt-1 h-1.5 w-11 rounded-full bg-accent/45 blur-[3px]"
          />
          {isStreaming && (
            <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-accent animate-pulse" />
          )}
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-accent-foreground">
              {unreadCount}
            </span>
          )}
        </span>
      )}
    </button>
  );
}
