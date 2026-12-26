import { useEffect, useRef } from 'react';
import { CopilotMessage } from './CopilotMessage';
import { SuggestedPrompts } from './SuggestedPrompts';
import { CopilotTypingIndicator } from './CopilotTypingIndicator';

export function CopilotMessageList({
  messages = [],
  currentPage,
  isStreaming,
  streamStatusMessage,
  speechSynthesis,
  onSelectPrompt,
  onNavigateAction,
  onConfirmAction,
  onCancelAction,
  onRetryMessage,
}) {
  const endRef = useRef(null);

  useEffect(() => {
    if (typeof endRef.current?.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isStreaming]);

  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
      {messages.length === 0 ? (
        <SuggestedPrompts currentPage={currentPage} onSelect={onSelectPrompt} />
      ) : (
        messages.map((msg, idx) => (
          <CopilotMessage
            key={msg.id || `msg-${idx}`}
            message={msg}
            speechSynthesis={speechSynthesis}
            onNavigateAction={onNavigateAction}
            onConfirmAction={onConfirmAction}
            onCancelAction={onCancelAction}
            onRetryMessage={onRetryMessage}
          />
        ))
      )}

      {isStreaming && <CopilotTypingIndicator statusMessage={streamStatusMessage} />}
      <div ref={endRef} />
    </div>
  );
}
