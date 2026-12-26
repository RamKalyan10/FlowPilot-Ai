import { Mic, MicOff, Square, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function VoiceControls({
  supported,
  listening,
  disabled,
  speaking,
  onToggleListening,
  onStopSpeaking,
}) {
  return (
    <div className="flex items-center gap-1">
      {speaking && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onStopSpeaking}
          title="Stop voice playback"
          aria-label="Stop voice playback"
          className="h-8 w-8 text-accent"
        >
          <VolumeX className="h-3.5 w-3.5" />
        </Button>
      )}
      <Button
        type="button"
        variant={listening ? 'destructive' : 'outline'}
        size="icon"
        disabled={disabled || !supported}
        onClick={onToggleListening}
        title={
          !supported
            ? 'Voice input unsupported in this browser'
            : listening
              ? 'Stop voice recording'
              : 'Start voice input'
        }
        aria-label={listening ? 'Stop voice recording' : 'Start voice input'}
        className="h-8 w-8 rounded-full"
      >
        {!supported ? (
          <MicOff className="h-3.5 w-3.5 opacity-60" />
        ) : listening ? (
          <Square className="h-3 w-3 fill-current" />
        ) : (
          <Mic className="h-3.5 w-3.5" />
        )}
      </Button>
    </div>
  );
}

export function SpeakMessageButton({ supported, isThisSpeaking, paused, onSpeak, onPause, onResume, onStop }) {
  if (!supported) return null;

  if (isThisSpeaking) {
    return (
      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={paused ? onResume : onPause}
          className="rounded px-1.5 py-0.5 text-[11px] text-accent hover:bg-accent/10"
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          onClick={onStop}
          className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
        >
          Stop
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSpeak}
      title="Listen to response"
      aria-label="Listen to response"
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
    >
      <Volume2 className="h-3 w-3" />
      <span>Listen</span>
    </button>
  );
}
