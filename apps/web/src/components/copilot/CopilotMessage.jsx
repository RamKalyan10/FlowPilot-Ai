import { useState } from 'react';
import { ArrowUpRight, Check, Copy, Mic, RefreshCw } from 'lucide-react';
import { renderSafeMarkdown } from '@/features/copilot/copilotFormatters';
import { WorkflowPreviewCard } from './WorkflowPreviewCard';
import { ClarificationCard } from './ClarificationCard';
import { ActionProposalCard } from './ActionProposalCard';
import { ToolExecutionStatus } from './ToolExecutionStatus';
import { SpeakMessageButton } from './VoiceControls';
import { Button } from '@/components/ui/button';

export function CopilotMessage({
  message,
  speechSynthesis,
  onNavigateAction,
  onConfirmAction,
  onCancelAction,
  onRetryMessage,
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const meta = message.metadata || {};

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message.content || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors in headless environments
    }
  }

  return (
    <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[92%] rounded-2xl border px-3.5 py-2.5 text-sm ${
          isUser
            ? 'border-accent/35 bg-accent/15 text-foreground'
            : 'border-[var(--hairline)] bg-surface-elevated/90 text-foreground'
        }`}
      >
        {isUser && message.inputMode === 'voice' && (
          <div className="mb-1 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-accent">
            <Mic className="h-2.5 w-2.5" />
            Voice transcript
          </div>
        )}

        <div className="break-words">{renderSafeMarkdown(message.content)}</div>

        {!isUser && (
          <>
            <ClarificationCard questions={meta.clarificationQuestions} />
            <WorkflowPreviewCard
              workflow={meta.workflow}
              validation={meta.validation}
              savedWorkflow={meta.savedWorkflow}
              onOpenEditor={(wfId) =>
                onNavigateAction?.({ type: 'navigate', routeKey: 'editor', params: { workflowId: wfId } })
              }
            />
            <ToolExecutionStatus toolResults={meta.toolResults} />
            {Array.isArray(meta.actionProposals) &&
              meta.actionProposals.map((prop) => (
                <ActionProposalCard
                  key={prop.id}
                  proposal={prop}
                  onConfirm={onConfirmAction}
                  onCancel={onCancelAction}
                />
              ))}

            {Array.isArray(meta.suggestedActions) && meta.suggestedActions.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {meta.suggestedActions.map((act, idx) => (
                  <Button
                    key={idx}
                    size="sm"
                    variant="outline"
                    pill
                    onClick={() => onNavigateAction?.(act)}
                    className="h-7 gap-1 text-[11px]"
                  >
                    <span>{act.label || 'Open'}</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </Button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {!isUser && (
        <div className="mt-1 flex items-center gap-2 px-1">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
            aria-label="Copy response"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <SpeakMessageButton
            supported={Boolean(speechSynthesis?.supported)}
            isThisSpeaking={Boolean(speechSynthesis?.speaking && speechSynthesis?.speakingId === message.id)}
            paused={Boolean(speechSynthesis?.paused)}
            onSpeak={() => speechSynthesis?.speak(message.content, message.id)}
            onPause={() => speechSynthesis?.pause()}
            onResume={() => speechSynthesis?.resume()}
            onStop={() => speechSynthesis?.stop()}
          />
        </div>
      )}

      {isUser && message._failed && onRetryMessage && (
        <button
          type="button"
          onClick={() => onRetryMessage(message.content)}
          className="mt-1 inline-flex items-center gap-1 px-1 text-[11px] text-red-400 hover:underline"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </button>
      )}
    </div>
  );
}
