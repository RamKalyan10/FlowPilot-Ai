import { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { useCopilotStore } from '@/stores/useCopilotStore';
import { useCopilot, DEFAULT_COPILOT_PREFERENCES } from '@/hooks/useCopilot';
import { useSpeechRecognition, SUPPORTED_VOICE_LANGUAGES } from '@/hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import { CopilotHeader } from './CopilotHeader';
import { CopilotMessageList } from './CopilotMessageList';
import { CopilotInput } from './CopilotInput';
import { ConversationHistory } from './ConversationHistory';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function CopilotPanel() {
  const {
    isOpen,
    isFullscreen,
    showHistory,
    showSettings,
    setShowHistory,
    activeSessionId,
    messages,
    isStreaming,
    streamStatusMessage,
    error,
    lastNavigationNotice,
    setLastNavigationNotice,
    setError,
  } = useCopilotStore();

  const [draftText, setDraftText] = useState('');
  const [inputMode, setInputMode] = useState('text');
  const [lastSubmitted, setLastSubmitted] = useState('');
  const [localPrefs, setLocalPrefs] = useState(DEFAULT_COPILOT_PREFERENCES);

  const speechSynthesis = useSpeechSynthesis({
    enabled: localPrefs.voiceEnabled,
    voiceName: localPrefs.preferredVoice,
    rate: localPrefs.speechRate,
    language: localPrefs.language,
  });

  const copilot = useCopilot({ speechSynthesis });

  useEffect(() => {
    setLocalPrefs(copilot.preferences);
  }, [copilot.preferences]);

  const voice = useSpeechRecognition({
    language: localPrefs.language || 'en-IN',
    onFinalTranscript: (text) => {
      setDraftText(text);
      setInputMode('voice');
    },
  });

  // Load persisted active session on mount if an activeSessionId was stored in sessionStorage
  useEffect(() => {
    if (isOpen && activeSessionId && messages.length === 0) {
      copilot.loadSession(activeSessionId).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeSessionId]);

  if (!isOpen) return null;

  function handleToggleListening() {
    if (voice.listening) {
      voice.stopListening();
    } else {
      speechSynthesis.stop();
      voice.startListening();
    }
  }

  async function handleSend(textOverride = null, modeOverride = null) {
    const text = (textOverride ?? draftText).trim();
    if (!text) return;
    if (voice.listening) voice.stopListening();

    const modeToUse = modeOverride || inputMode;
    setLastSubmitted(text);
    if (!textOverride) {
      setDraftText('');
      setInputMode('text');
      voice.resetTranscript();
    }
    await copilot.sendMessage(text, { inputMode: modeToUse });
  }

  return (
    <aside
      aria-label="Kernel"
      data-testid="copilot-panel"
      className={cn(
        'fixed z-50 flex flex-col overflow-hidden border border-[var(--hairline-strong)] bg-surface/98 shadow-2xl backdrop-blur-xl transition-all duration-200',
        isFullscreen
          ? 'inset-0 rounded-none'
          : 'inset-0 sm:inset-auto sm:right-5 sm:bottom-20 sm:h-[min(78vh,680px)] sm:w-[420px] sm:rounded-2xl'
      )}
    >
      <CopilotHeader
        currentPage={copilot.context.currentPage}
        onNewSession={() => {
          setDraftText('');
          setInputMode('text');
          copilot.startNewSession();
        }}
      />

      {lastNavigationNotice && (
        <div className="flex items-center justify-between border-b bg-accent/10 px-4 py-1.5 text-[11px] text-accent">
          <span className="truncate">{lastNavigationNotice}</span>
          <button
            type="button"
            onClick={() => setLastNavigationNotice(null)}
            className="ml-2 text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      )}

      {showHistory ? (
        <ConversationHistory
          sessions={copilot.sessions}
          activeSessionId={activeSessionId}
          onNew={() => {
            setShowHistory(false);
            copilot.startNewSession();
          }}
          onSelect={(sid) => {
            setShowHistory(false);
            copilot.loadSession(sid);
          }}
          onDelete={(sid) => copilot.removeSession(sid)}
        />
      ) : showSettings ? (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          <div className="verity-eyebrow text-[10px]">Voice & Kernel Preferences</div>

          <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--hairline)] bg-background/60 p-3">
            <span>Enable voice synthesis</span>
            <input
              type="checkbox"
              checked={Boolean(localPrefs.voiceEnabled)}
              onChange={(e) => {
                const next = { ...localPrefs, voiceEnabled: e.target.checked };
                setLocalPrefs(next);
                copilot.savePreferences({ voiceEnabled: e.target.checked });
              }}
            />
          </label>

          <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--hairline)] bg-background/60 p-3">
            <span>Auto-speak short replies</span>
            <input
              type="checkbox"
              checked={Boolean(localPrefs.autoSpeak)}
              onChange={(e) => {
                const next = { ...localPrefs, autoSpeak: e.target.checked };
                setLocalPrefs(next);
                copilot.savePreferences({ autoSpeak: e.target.checked });
              }}
            />
          </label>

          <div className="space-y-1.5">
            <label htmlFor="copilot-lang" className="block font-medium text-foreground-secondary">
              Speech Language
            </label>
            <Select
              id="copilot-lang"
              value={localPrefs.language || 'en-IN'}
              onChange={(e) => {
                const next = { ...localPrefs, language: e.target.value };
                setLocalPrefs(next);
                copilot.savePreferences({ language: e.target.value });
              }}
              className="h-8 text-xs"
            >
              {SUPPORTED_VOICE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="copilot-rate" className="block font-medium text-foreground-secondary">
              Speech Rate ({Number(localPrefs.speechRate || 1).toFixed(1)}x)
            </label>
            <input
              id="copilot-rate"
              type="range"
              min="0.7"
              max="1.6"
              step="0.1"
              value={localPrefs.speechRate || 1.0}
              onChange={(e) => {
                const val = Number(e.target.value);
                setLocalPrefs({ ...localPrefs, speechRate: val });
                copilot.savePreferences({ speechRate: val });
              }}
              className="w-full"
            />
          </div>

          {speechSynthesis.voices.length > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="copilot-voice" className="block font-medium text-foreground-secondary">
                Voice
              </label>
              <Select
                id="copilot-voice"
                value={localPrefs.preferredVoice || ''}
                onChange={(e) => {
                  const next = { ...localPrefs, preferredVoice: e.target.value };
                  setLocalPrefs(next);
                  copilot.savePreferences({ preferredVoice: e.target.value });
                }}
                className="h-8 text-xs"
              >
                <option value="">System Default</option>
                {speechSynthesis.voices.slice(0, 20).map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="pt-2 border-t">
            <Button
              size="sm"
              variant="destructive"
              pill
              onClick={() => copilot.clearMemory()}
              className="w-full gap-1.5 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Stored Kernel Memory
            </Button>
          </div>
        </div>
      ) : (
        <>
          <CopilotMessageList
            messages={messages}
            currentPage={copilot.context.currentPage}
            isStreaming={isStreaming}
            streamStatusMessage={streamStatusMessage}
            speechSynthesis={speechSynthesis}
            onSelectPrompt={(p) => handleSend(p, 'text')}
            onNavigateAction={(act) => copilot.applyNavigation(act)}
            onConfirmAction={(actionId) => copilot.confirmAction(actionId)}
            onCancelAction={(actionId) => copilot.cancelAction(actionId)}
            onRetryMessage={(txt) => handleSend(txt, 'text')}
          />

          {error && (
            <div
              role="alert"
              className="mx-3.5 mb-2 flex items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400"
            >
              <span className="truncate">{error}</span>
              <div className="flex items-center gap-2 shrink-0">
                {lastSubmitted && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      handleSend(lastSubmitted, 'text');
                    }}
                    className="inline-flex items-center gap-1 underline hover:text-red-300"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                )}
              </div>
            </div>
          )}

          <CopilotInput
            value={draftText}
            onChange={(val) => {
              setDraftText(val);
              if (!val.trim()) setInputMode('text');
            }}
            inputMode={inputMode}
            onSend={() => handleSend()}
            onStop={copilot.stopGeneration}
            isStreaming={isStreaming}
            voice={voice}
            speechSynthesis={speechSynthesis}
            onToggleListening={handleToggleListening}
          />
        </>
      )}
    </aside>
  );
}
