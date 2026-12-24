import { cn } from '@/lib/utils';

const variants = {
  default:
    'bg-primary text-primary-foreground hover:bg-primary/90 shadow-[0_1px_0_0_rgba(255,255,255,0.18)_inset]',
  accent:
    'bg-accent text-accent-foreground hover:bg-accent/90 font-semibold',
  secondary:
    'bg-secondary text-secondary-foreground border border-white/10 hover:bg-surface-elevated hover:border-white/15',
  outline:
    'border border-[var(--hairline-strong)] bg-transparent text-foreground hover:bg-foreground/[0.04] hover:border-foreground/25',
  ghost:
    'text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground',
  destructive:
    'bg-destructive/15 text-red-600 dark:text-red-400 border border-destructive/30 hover:bg-destructive/25',
};

const sizes = {
  default: 'h-9 px-4 py-2 text-sm',
  sm: 'h-8 px-3 text-xs',
  lg: 'h-11 px-6 text-sm',
  icon: 'h-9 w-9',
};

export function Button({ className, variant = 'default', size = 'default', pill = false, ...props }) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 active:scale-[0.985]',
        pill ? 'rounded-full' : 'rounded-lg',
        variants[variant] || variants.default,
        sizes[size] || sizes.default,
        className
      )}
      {...props}
    />
  );
}
