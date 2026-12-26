import { ArrowUpRight, CheckCircle2, AlertTriangle, Workflow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function WorkflowPreviewCard({ workflow, validation, savedWorkflow, onOpenEditor }) {
  if (!workflow && !savedWorkflow) return null;

  const name = savedWorkflow?.name || workflow?.name || 'Generated Workflow';
  const description = workflow?.description || '';
  const nodeCount = savedWorkflow?.nodeCount || workflow?.nodes?.length || 0;
  const triggerNode = workflow?.nodes?.find((n) => n.id === workflow?.trigger?.nodeId);
  const triggerType = triggerNode?.type || 'trigger.manual';
  const valid = validation ? validation.valid : Boolean(savedWorkflow);

  return (
    <div className="mt-2.5 rounded-xl border border-[var(--hairline-strong)] bg-background/75 p-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Workflow className="h-4 w-4 shrink-0 text-accent" />
          <span className="truncate font-semibold text-foreground">{name}</span>
        </div>
        <Badge variant={valid ? 'success' : 'destructive'} mono>
          {savedWorkflow ? `v${savedWorkflow.currentVersion || 1} saved` : valid ? 'valid' : 'invalid'}
        </Badge>
      </div>

      {description && <p className="mt-1.5 text-[11.5px] text-muted-foreground">{description}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
        <span>Trigger: {triggerType}</span>
        <span>·</span>
        <span>{nodeCount} nodes</span>
        {savedWorkflow?.id && (
          <>
            <span>·</span>
            <span className="truncate">ID: {savedWorkflow.id.slice(0, 8)}</span>
          </>
        )}
      </div>

      {validation && !validation.valid && validation.errors?.length > 0 && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-[11px] text-red-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{validation.errors[0]?.message || 'Validation error'}</span>
        </div>
      )}

      {savedWorkflow?.id && (
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Draft saved
          </span>
          <Button
            size="sm"
            variant="outline"
            pill
            onClick={() => onOpenEditor?.(savedWorkflow.id)}
            className="h-7 gap-1 text-[11px]"
          >
            Open Editor
            <ArrowUpRight className="h-3 w-3" />
          </Button>
        </div>
      )}
    </div>
  );
}
