import { StickyNote, X } from 'lucide-react';

export function StickyNoteNode({ id, data, selected }) {
  return (
    <div
      className={`min-w-[200px] max-w-[260px] rounded-xl border p-3 shadow-lg transition-all ${
        selected
          ? 'border-amber-400/80 bg-amber-950/75 ring-2 ring-amber-400/25'
          : 'border-amber-500/35 bg-amber-950/55 hover:border-amber-400/55'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-amber-300">
        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider">
          <StickyNote className="h-3 w-3" />
          Note
        </span>
        {typeof data?.onDelete === 'function' && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onDelete(id);
            }}
            className="rounded p-0.5 text-amber-300/70 hover:bg-amber-400/15 hover:text-amber-200"
            title="Delete sticky note"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      <textarea
        rows={3}
        value={data?.text || ''}
        placeholder="Write workflow note..."
        onChange={(e) => data?.onChangeText?.(id, e.target.value)}
        className="nodrag nowheel w-full resize-none rounded-md border border-amber-500/20 bg-black/25 p-1.5 text-xs leading-relaxed text-amber-100 placeholder:text-amber-300/40 focus:border-amber-400/50 focus:outline-none"
      />
    </div>
  );
}
