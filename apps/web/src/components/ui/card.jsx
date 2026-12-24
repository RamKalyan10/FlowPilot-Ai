import { cn } from '@/lib/utils';

export function Card({ className, hover = false, ...props }) {
  return (
    <div
      className={cn(
        'verity-card rounded-2xl text-card-foreground',
        hover && 'verity-card-hover',
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }) {
  return <div className={cn('flex flex-col space-y-1.5 p-6', className)} {...props} />;
}

export function CardTitle({ className, ...props }) {
  return <h3 className={cn('text-[17px] font-medium leading-snug tracking-[-0.02em]', className)} {...props} />;
}

export function CardDescription({ className, ...props }) {
  return <p className={cn('text-[14px] leading-relaxed text-muted-foreground', className)} {...props} />;
}

export function CardContent({ className, ...props }) {
  return <div className={cn('p-6 pt-0', className)} {...props} />;
}
