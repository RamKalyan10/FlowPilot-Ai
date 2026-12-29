import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeCopilotAudio } from '@/services/copilotApi';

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

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read recorded audio'));
    reader.readAsDataURL(blob);
  });
}

function pickRecorderMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

/**
 * Hybrid Speech Recognition hook:
 * Uses built-in MediaRecorder + FlowPilot Whisper transcription on Brave/Firefox or whenever
 * browser cloud SpeechRecognition is blocked/returns no-speech, ensuring reliable voice input everywhere.
 */
export function useSpeechRecognition({ language = 'en-IN', timeoutMs = 45000, onFinalTranscript } = {}) {
  const RecognitionCtor =
    typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  const hasMediaRecorder =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';
  const supported = Boolean(RecognitionCtor) || hasMediaRecorder;

  const [voiceState, setVoiceState] = useState(VOICE_STATES.IDLE);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState('auto'); // 'auto' | 'recorder' | 'browser'

  const recognitionRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const preferRecorderRef = useRef(false);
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

  const releaseStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearTimers();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        setVoiceState(VOICE_STATES.TRANSCRIBING);
        setListening(false);
        recorderRef.current.stop();
        return;
      } catch {
        releaseStream();
      }
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore stop errors when already stopped
    }
    releaseStream();
    setListening(false);
    setInterimTranscript('');
    setVoiceState((prev) => (prev === VOICE_STATES.ERROR ? prev : VOICE_STATES.IDLE));
  }, [clearTimers, releaseStream]);

  const resetTranscript = useCallback(() => {
    finalRef.current = '';
    setTranscript('');
    setInterimTranscript('');
    setError('');
  }, []);

  const startMediaRecorder = useCallback(async () => {
    if (!hasMediaRecorder) {
      setError('Microphone recording is unavailable in this browser.');
      setVoiceState(VOICE_STATES.ERROR);
      return;
    }
    setError('');
    setVoiceState(VOICE_STATES.REQUESTING_PERMISSION);

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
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
      chunksRef.current = [];
      const mimeType = pickRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      setMode('recorder');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        clearTimers();
        releaseStream();
        setListening(false);
        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: actualMime });
        chunksRef.current = [];
        recorderRef.current = null;

        if (blob.size < 128) {
          setError('No audio captured. Hold/record a short phrase before stopping.');
          setVoiceState(VOICE_STATES.ERROR);
          return;
        }

        setVoiceState(VOICE_STATES.TRANSCRIBING);
        try {
          const dataUrl = await blobToBase64(blob);
          const audioBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          const res = await transcribeCopilotAudio({
            audioBase64,
            mimeType: actualMime,
            language: language || 'en-IN',
          });
          const text = String(res?.text || '').trim();
          if (!text) {
            setError('No speech detected in recording. Please speak clearly and try again.');
            setVoiceState(VOICE_STATES.ERROR);
            return;
          }
          const combined = `${finalRef.current} ${text}`.trim();
          finalRef.current = combined;
          setTranscript(combined);
          if (onFinalRef.current) onFinalRef.current(combined);
          setVoiceState(VOICE_STATES.IDLE);
        } catch (err) {
          setError(err.message || 'Audio transcription failed. Check your network and try again.');
          setVoiceState(VOICE_STATES.ERROR);
        }
      };

      recorder.start(250);
      setListening(true);
      setVoiceState(VOICE_STATES.LISTENING);

      timeoutRef.current = setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      }, timeoutMs);
    } catch (recErr) {
      releaseStream();
      setError(recErr.message || 'Unable to start audio recording.');
      setListening(false);
      setVoiceState(VOICE_STATES.ERROR);
    }
  }, [clearTimers, hasMediaRecorder, language, releaseStream, timeoutMs]);

  const startListening = useCallback(async () => {
    if (!supported) {
      setError('Voice recognition is not supported in this browser. Please type your message instead.');
      setVoiceState(VOICE_STATES.ERROR);
      return;
    }

    let isBrave = false;
    try {
      isBrave = Boolean(navigator?.brave && (await navigator.brave.isBrave()));
    } catch {
      isBrave = false;
    }

    // Prefer MediaRecorder + Whisper on Brave/Firefox or after browser Web Speech failure
    if ((preferRecorderRef.current || isBrave || !RecognitionCtor) && hasMediaRecorder) {
      await startMediaRecorder();
      return;
    }

    setError('');
    setVoiceState(VOICE_STATES.REQUESTING_PERMISSION);

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = language || 'en-IN';
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;
      setMode('browser');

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
        if ((code === 'no-speech' || code === 'network' || code === 'service-not-allowed') && hasMediaRecorder) {
          preferRecorderRef.current = true;
          setListening(false);
          setInterimTranscript('');
          if (!finalRef.current) {
            setError('Browser cloud speech unavailable here — switched to built-in Whisper audio capture. Tap the mic to record, then tap Stop.');
            setVoiceState(VOICE_STATES.ERROR);
            return;
          }
        }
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
        setVoiceState((prev) =>
          prev === VOICE_STATES.ERROR || prev === VOICE_STATES.TRANSCRIBING ? prev : VOICE_STATES.IDLE
        );
      };

      recognitionRef.current = recognition;
      recognition.start();

      timeoutRef.current = setTimeout(() => {
        stopListening();
      }, timeoutMs);
    } catch (startErr) {
      if (hasMediaRecorder) {
        preferRecorderRef.current = true;
        await startMediaRecorder();
        return;
      }
      setError(startErr.message || 'Could not start speech recognition.');
      setListening(false);
      setVoiceState(VOICE_STATES.ERROR);
    }
  }, [RecognitionCtor, clearTimers, hasMediaRecorder, language, startMediaRecorder, stopListening, supported, timeoutMs]);

  useEffect(() => {
    return () => {
      clearTimers();
      releaseStream();
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore cleanup
      }
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup error
      }
    };
  }, [clearTimers, releaseStream]);

  return {
    supported,
    mode,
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
