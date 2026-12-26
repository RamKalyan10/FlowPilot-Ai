import { MessageSquare, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function ConversationHistory({ sessions = [], activeSessionId, onSelect, onDelete, onNew }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <span className="verity-eyebrow text-[10px]">Conversation History</span>
        <Button size="sm" variant="outline" pill onClick={onNew} className="h-7 text-[11px]">
          New Chat
        </Button>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-3">
        {sessions.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            No saved conversations in this workspace yet.
          </p>
        ) : (
          sessions.map((s) => (
            <div
              key={s.id}
              className={cn(
                'group flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors',
                s.id === activeSessionId
                  ? 'border-accent/40 bg-accent/10 text-foreground'
                  : 'border-[var(--hairline)] bg-background/50 text-muted-foreground hover:border-[var(--hairline-strong)] hover:text-foreground'
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(s.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="truncate font-medium">{s.title || 'New Kernel Session'}</span>
              </button>
              <button
                type="button"
                onClick={() => onDelete(s.id)}
                aria-label={`Delete conversation ${s.title || s.id}`}
                className="rounded p-1 text-muted-foreground opacity-70 hover:bg-red-500/15 hover:text-red-400 hover:opacity-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
