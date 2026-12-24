import { cn } from '@/lib/utils';

export function BrandMark({ className, compact = false }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span
        aria-hidden="true"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-white text-[#080a0c]"
      >
        {/* Crisp 4-point star emblem matching Verity */}
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
          <path d="M12 2.5C12.9 8.1 15.9 11.1 21.5 12C15.9 12.9 12.9 15.9 12 21.5C11.1 15.9 8.1 12.9 2.5 12C8.1 11.1 11.1 8.1 12 2.5Z" />
        </svg>
      </span>
      {!compact && (
        <span className="text-[17px] font-semibold tracking-[-0.03em] text-foreground">
          FlowPilot
        </span>
      )}
    </span>
  );
}
