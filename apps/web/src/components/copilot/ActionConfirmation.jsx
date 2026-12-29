import { useState } from 'react';
import { Check, Loader2, ShieldAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function ActionConfirmation({ proposal, onConfirm, onCancel }) {
  const [status, setStatus] = useState(proposal?.status || 'pending');
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  if (!proposal) return null;

  const payload = proposal.payload || {};
  const isWorkflowChange = proposal.action_type === 'apply_workflow_change';

  async function handleConfirm() {
    setBusy(true);
    setErrMsg('');
    try {
      await onConfirm(proposal.id);
      setStatus('executed');
    } catch (err) {
      setErrMsg(err.message || 'Confirmation failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    setErrMsg('');
    try {
      await onCancel(proposal.id);
      setStatus('cancelled');
    } catch (err) {
      setErrMsg(err.message || 'Cancel failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-amber-300">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{isWorkflowChange ? 'Workflow Change Proposal' : 'Confirmation Required'}</span>
        </div>
        <Badge variant={status === 'executed' ? 'success' : status === 'cancelled' ? 'secondary' : 'outline'} mono>
          {status}
        </Badge>
      </div>

      <div className="mt-1.5 font-mono text-[11px] text-foreground">
        Action: {proposal.action_type} · Risk: {proposal.risk_level}
      </div>

      {isWorkflowChange ? (
        <div className="mt-2 space-y-1.5 text-[11.5px] text-foreground-secondary">
          {payload.beforeSummary && (
            <div>
              <span className="font-semibold text-foreground">Before:</span> {payload.beforeSummary}
            </div>
          )}
          {payload.afterSummary && (
            <div>
              <span className="font-semibold text-foreground">After:</span> {payload.afterSummary}
            </div>
          )}
          {payload.diff && (
            <div className="mt-1.5 rounded-lg border border-amber-500/25 bg-black/25 p-2 font-mono text-[10px] space-y-1">
              {payload.diff.addedNodes?.length > 0 && (
                <div className="text-emerald-300">
                  + Added: {payload.diff.addedNodes.map((n) => `${n.label} (${n.type})`).join(', ')}
                </div>
              )}
              {payload.diff.removedNodes?.length > 0 && (
                <div className="text-red-300">
                  - Removed: {payload.diff.removedNodes.map((n) => `${n.label} (${n.type})`).join(', ')}
                </div>
              )}
              {payload.diff.modifiedNodes?.length > 0 && (
                <div className="text-amber-200">
                  ~ Modified: {payload.diff.modifiedNodes.map((n) => `${n.label} [${n.changedFields?.join(', ')}]`).join(', ')}
                </div>
              )}
              {payload.diff.settingsChanged && (
                <div className="text-sky-300">~ Workflow settings / schedule updated</div>
              )}
            </div>
          )}
          <p className="text-[10px] text-muted-foreground">
            Saves as a new draft version (does not overwrite published live workflow).
          </p>
        </div>
      ) : (
        payload.consequences && (
          <p className="mt-1.5 text-[11.5px] text-foreground-secondary">{payload.consequences}</p>
        )
      )}

      {errMsg && <p className="mt-1.5 text-[11px] text-red-400">{errMsg}</p>}

      {status === 'pending' && (
        <div className="mt-2.5 flex items-center gap-2">
          <Button size="sm" pill disabled={busy} onClick={handleConfirm} className="h-7 gap-1 text-[11px]">
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
            Confirm
          </Button>
          <Button size="sm" variant="outline" pill disabled={busy} onClick={handleCancel} className="h-7 gap-1 text-[11px]">
            <X className="h-3 w-3" />
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

export function ActionProposalCard(props) {
  return <ActionConfirmation {...props} />;
}
