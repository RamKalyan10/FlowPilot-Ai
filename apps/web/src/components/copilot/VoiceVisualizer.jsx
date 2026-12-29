import { VOICE_STATES } from '@/hooks/useSpeechRecognition';

export function VoiceVisualizer({ voiceState, interimTranscript, mode }) {
  const active =
    voiceState === VOICE_STATES.LISTENING || voiceState === VOICE_STATES.TRANSCRIBING;
  if (!active && voiceState !== VOICE_STATES.REQUESTING_PERMISSION) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-accent/35 bg-accent/10 px-3 py-2 text-xs"
    >
      <div className="flex items-center gap-2 min-w-0">
        {active ? (
          <span className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
            <span className="w-0.5 h-2 rounded-full bg-accent animate-pulse" />
            <span className="w-0.5 h-3.5 rounded-full bg-accent animate-pulse [animation-delay:120ms]" />
            <span className="w-0.5 h-2.5 rounded-full bg-accent animate-pulse [animation-delay:240ms]" />
          </span>
        ) : (
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
        )}
        <span className="font-medium text-accent">
          {voiceState === VOICE_STATES.REQUESTING_PERMISSION
            ? 'Requesting microphone...'
            : voiceState === VOICE_STATES.TRANSCRIBING
              ? mode === 'recorder'
                ? 'Transcribing audio...'
                : 'Transcribing...'
              : 'Listening...'}
        </span>
        {interimTranscript && (
          <span className="truncate text-muted-foreground italic">{interimTranscript}</span>
        )}
      </div>
      <span className="font-mono text-[10px] text-muted-foreground">
        {voiceState === VOICE_STATES.TRANSCRIBING
          ? 'Please wait'
          : mode === 'recorder'
            ? 'Tap Stop when done'
            : 'Speak now'}
      </span>
    </div>
  );
}
