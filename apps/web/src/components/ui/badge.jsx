import { cn } from '@/lib/utils';

const badgeVariants = {
  default: 'bg-accent/10 text-accent border-accent/25',
  success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
  warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25',
  destructive: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25',
  secondary: 'bg-foreground/[0.05] text-muted-foreground border-[var(--hairline)]',
  outline: 'bg-transparent text-foreground-secondary border-[var(--hairline-strong)]',
};

export function Badge({ className, variant = 'default', dot = false, mono = false, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-4 tracking-tight whitespace-nowrap',
        mono && 'font-mono uppercase tracking-[0.04em] text-[10px]',
        badgeVariants[variant] || badgeVariants.default,
        className
      )}
      {...props}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            variant === 'success' && 'bg-emerald-500',
            variant === 'warning' && 'bg-amber-500',
            variant === 'destructive' && 'bg-red-500',
            variant === 'default' && 'bg-accent',
            (variant === 'secondary' || variant === 'outline') && 'bg-muted-foreground'
          )}
        />
      )}
      {children}
    </span>
  );
}
