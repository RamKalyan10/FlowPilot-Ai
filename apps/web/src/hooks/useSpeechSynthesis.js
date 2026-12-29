import { useCallback, useEffect, useState } from 'react';

function pickBestVoice(voices, voiceName, language) {
  if (!voices || voices.length === 0) return null;
  if (voiceName) {
    const exactName = voices.find((v) => v.name === voiceName);
    if (exactName) return exactName;
  }
  const targetLang = String(language || 'en-IN').toLowerCase();
  const baseLang = targetLang.split('-')[0];
  return (
    voices.find((v) => String(v.lang || '').toLowerCase() === targetLang) ||
    voices.find((v) => String(v.lang || '').toLowerCase().startsWith(baseLang)) ||
    voices.find((v) => v.default) ||
    voices[0]
  );
}

/**
 * Provider-abstracted browser SpeechSynthesis hook.
 * Safely matches available OS voices and recovers paused Chromium queues cleanly.
 */
export function useSpeechSynthesis({ enabled = true, voiceName = '', rate = 1.0, language = 'en-IN' } = {}) {
  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [voices, setVoices] = useState([]);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setVoices(list);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [supported]);

  const stop = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
    setSpeakingId(null);
  }, [supported]);

  const pause = useCallback(() => {
    if (!supported || !speaking) return;
    window.speechSynthesis.pause();
    setPaused(true);
  }, [supported, speaking]);

  const resume = useCallback(() => {
    if (!supported || !paused) return;
    window.speechSynthesis.resume();
    setPaused(false);
  }, [supported, paused]);

  const speak = useCallback(
    (text, messageId = null) => {
      if (!supported || !enabled) return false;
      setError('');
      const clean = String(text || '')
        .replace(/```[\s\S]*?```/g, 'code block')
        .replace(/[*`#]/g, '')
        .trim();
      if (!clean) return false;

      window.speechSynthesis.cancel();
      window.speechSynthesis.resume?.();

      const liveVoices = voices.length > 0 ? voices : window.speechSynthesis.getVoices() || [];
      const chosen = pickBestVoice(liveVoices, voiceName, language);

      const utterance = new SpeechSynthesisUtterance(clean.slice(0, 1800));
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang || language || 'en-US';
      } else {
        utterance.lang = language || 'en-US';
      }
      utterance.rate = Math.min(2.0, Math.max(0.5, Number(rate || 1.0)));

      utterance.onstart = () => {
        setSpeaking(true);
        setPaused(false);
        setSpeakingId(messageId);
      };
      utterance.onend = () => {
        setSpeaking(false);
        setPaused(false);
        setSpeakingId(null);
      };
      utterance.onerror = (ev) => {
        setSpeaking(false);
        setPaused(false);
        setSpeakingId(null);
        if (ev?.error && ev.error !== 'interrupted' && ev.error !== 'canceled') {
          setError(`Audio playback unavailable (${ev.error}). Check OS text-to-speech voices.`);
        }
      };

      window.speechSynthesis.speak(utterance);
      return true;
    },
    [supported, enabled, language, rate, voiceName, voices]
  );

  return {
    supported,
    voices,
    speaking,
    paused,
    speakingId,
    error,
    speak,
    stop,
    pause,
    resume,
  };
}
