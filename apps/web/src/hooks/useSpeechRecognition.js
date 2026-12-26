import { useCallback, useEffect, useRef, useState } from 'react';

export const VOICE_STATES = {
  IDLE: 'idle',
  REQUESTING_PERMISSION: 'requesting_permission',
  LISTENING: 'listening',
  TRANSCRIBING: 'transcribing',
  PROCESSING: 'processing',
  SPEAKING: 'speaking',
  INTERRUPTED: 'interrupted',
  ERROR: 'error',
};

export const SUPPORTED_VOICE_LANGUAGES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'te-IN', label: 'Telugu (India — experimental)' },
];

/**
 * Provider-abstracted browser SpeechRecognition hook.
 * Only activates microphone on explicit user interaction and cleans up cleanly on unmount.
 */
export function useSpeechRecognition({ language = 'en-IN', timeoutMs = 45000, onFinalTranscript } = {}) {
  const RecognitionCtor =
    typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  const supported = Boolean(RecognitionCtor);

  const [voiceState, setVoiceState] = useState(VOICE_STATES.IDLE);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState('');

  const recognitionRef = useRef(null);
  const timeoutRef = useRef(null);
  const finalRef = useRef('');
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  const clearTimers = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearTimers();
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore stop errors when already stopped
    }
    setListening(false);
    setInterimTranscript('');
    setVoiceState((prev) => (prev === VOICE_STATES.ERROR ? prev : VOICE_STATES.IDLE));
  }, [clearTimers]);

  const resetTranscript = useCallback(() => {
    finalRef.current = '';
    setTranscript('');
    setInterimTranscript('');
    setError('');
  }, []);

  const startListening = useCallback(async () => {
    if (!supported) {
      setError('Voice recognition is not supported in this browser. Please type your message instead.');
      setVoiceState(VOICE_STATES.ERROR);
      return;
    }

    setError('');
    setVoiceState(VOICE_STATES.REQUESTING_PERMISSION);

    try {
      // Explicitly verify microphone access when getUserMedia is available
      if (navigator?.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch (permErr) {
      const msg =
        permErr?.name === 'NotAllowedError' || permErr?.name === 'PermissionDeniedError'
          ? 'Microphone permission denied. Allow microphone access in your browser settings to use voice input.'
          : 'Unable to access microphone. Check your audio input device and browser permissions.';
      setError(msg);
      setListening(false);
      setVoiceState(VOICE_STATES.ERROR);
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = language || 'en-IN';
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;

      finalRef.current = '';
      setTranscript('');
      setInterimTranscript('');

      recognition.onstart = () => {
        setListening(true);
        setVoiceState(VOICE_STATES.LISTENING);
      };

      recognition.onresult = (event) => {
        setVoiceState(VOICE_STATES.TRANSCRIBING);
        let interim = '';
        let committed = finalRef.current;

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          const confidence = typeof res[0]?.confidence === 'number' ? res[0].confidence : 1;
          if (res.isFinal) {
            if (confidence === 0 || confidence >= 0.25) {
              committed = `${committed} ${text}`.trim();
            }
          } else {
            interim += text;
          }
        }

        finalRef.current = committed;
        setTranscript(committed);
        setInterimTranscript(interim.trim());
        const combined = `${committed} ${interim}`.trim();
        if (combined && onFinalRef.current) {
          onFinalRef.current(combined);
        }
      };

      recognition.onerror = (event) => {
        clearTimers();
        const code = event?.error;
        const msg =
          code === 'not-allowed' || code === 'service-not-allowed'
            ? 'Microphone permission denied. Please allow microphone access in browser settings.'
            : code === 'no-speech'
              ? 'No speech detected. Try speaking closer to the microphone.'
              : code === 'audio-capture'
                ? 'No microphone detected.'
                : code === 'aborted'
                  ? ''
                  : `Speech recognition error (${code || 'unknown'}).`;
        setListening(false);
        setInterimTranscript('');
        if (msg) {
          setError(msg);
          setVoiceState(VOICE_STATES.ERROR);
        } else {
          setVoiceState(VOICE_STATES.IDLE);
        }
      };

      recognition.onend = () => {
        clearTimers();
        setListening(false);
        setInterimTranscript('');
        setVoiceState((prev) => (prev === VOICE_STATES.ERROR ? prev : VOICE_STATES.IDLE));
      };

      recognitionRef.current = recognition;
      recognition.start();

      timeoutRef.current = setTimeout(() => {
        stopListening();
      }, timeoutMs);
    } catch (startErr) {
      setError(startErr.message || 'Could not start speech recognition.');
      setListening(false);
      setVoiceState(VOICE_STATES.ERROR);
    }
  }, [RecognitionCtor, clearTimers, language, stopListening, supported, timeoutMs]);

  useEffect(() => {
    return () => {
      clearTimers();
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup error
      }
    };
  }, [clearTimers]);

  return {
    supported,
    listening,
    voiceState,
    transcript,
    interimTranscript,
    error,
    startListening,
    stopListening,
    resetTranscript,
  };
}
