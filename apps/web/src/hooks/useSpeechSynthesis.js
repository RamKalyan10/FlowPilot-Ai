import { useCallback, useEffect, useState } from 'react';

/**
 * Provider-abstracted browser SpeechSynthesis hook.
 * Allows speaking assistant replies, pause/resume, stop, and interrupting speech when recording starts.
 */
export function useSpeechSynthesis({ enabled = true, voiceName = '', rate = 1.0, language = 'en-IN' } = {}) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

  const [voices, setVoices] = useState([]);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);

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
      const clean = String(text || '')
        .replace(/```[\s\S]*?```/g, 'code block')
        .replace(/[*`#]/g, '')
        .trim();
      if (!clean) return false;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean.slice(0, 1800));
      utterance.lang = language || 'en-IN';
      utterance.rate = Math.min(2.0, Math.max(0.5, Number(rate || 1.0)));

      if (voiceName && voices.length > 0) {
        const chosen = voices.find((v) => v.name === voiceName);
        if (chosen) utterance.voice = chosen;
      }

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
      utterance.onerror = () => {
        setSpeaking(false);
        setPaused(false);
        setSpeakingId(null);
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
    speak,
    stop,
    pause,
    resume,
  };
}
