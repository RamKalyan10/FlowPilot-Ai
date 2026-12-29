import { Send, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { VoiceControls } from './VoiceControls';
import { VoiceVisualizer } from './VoiceVisualizer';

const MAX_LENGTH = 10000;

export function CopilotInput({
  value,
  onChange,
  inputMode,
  onSend,
  onStop,
  isStreaming,
  voice,
  speechSynthesis,
  onToggleListening,
}) {
  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim()) {
        onSend();
      }
    }
  }

  return (
    <div className="border-t bg-surface/95 px-3.5 py-3">
      <VoiceVisualizer voiceState={voice.voiceState} interimTranscript={voice.interimTranscript} mode={voice.mode} />

      {(voice.error || speechSynthesis?.error) && (
        <p role="alert" className="mb-2 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-400">
          {voice.error || speechSynthesis?.error}
        </p>
      )}

      <div className="rounded-xl border border-[var(--hairline-strong)] bg-background/80 p-2 focus-within:border-accent/60">
        <Textarea
          rows={2}
          value={value}
          maxLength={MAX_LENGTH}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            voice.supported
              ? 'Ask Kernel to build, navigate, or troubleshoot... (Enter to send)'
              : 'Type a message to Kernel... (Voice unsupported in this browser)'
          }
          aria-label="Kernel message input"
          className="min-h-[48px] resize-none border-0 bg-transparent p-1 text-sm shadow-none focus-visible:ring-0"
        />

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
            <VoiceControls
              supported={voice.supported}
              listening={voice.listening}
              disabled={isStreaming}
              speaking={Boolean(speechSynthesis?.speaking)}
              onToggleListening={onToggleListening}
              onStopSpeaking={() => speechSynthesis?.stop()}
            />
            {inputMode === 'voice' && value.trim() && (
              <span className="font-mono text-accent">Edit transcript or send</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] text-muted-foreground">
              {value.length}/{MAX_LENGTH}
            </span>
            {isStreaming ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                pill
                onClick={onStop}
                className="h-8 gap-1 text-xs"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                pill
                disabled={!value.trim()}
                onClick={onSend}
                aria-label="Send message"
                className="h-8 gap-1.5 text-xs"
              >
                <Send className="h-3 w-3" />
                Send
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
