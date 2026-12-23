export function isSpeechRecognitionSupported() {
  return Boolean(
    typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

export function createSpeechRecognition({ lang = 'en-US', onResult, onError, onEnd }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const recognition = new SR();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let finalText = '';
    let interimText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalText += transcript;
      } else {
        interimText += transcript;
      }
    }
    onResult?.({ finalText, interimText });
  };

  recognition.onerror = (event) => {
    onError?.(event.error || 'unknown');
  };

  recognition.onend = () => {
    onEnd?.();
  };

  return recognition;
}

export function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Strip markdown syntax so TTS sounds natural instead of reading asterisks/hashes aloud.
 */
export function stripMarkdownForSpeech(text = '') {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]{1,3}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speakText(text, { voiceName, rate = 1.0, pitch = 1.0, onEnd, onError } = {}) {
  if (!isSpeechSynthesisSupported()) return false;
  window.speechSynthesis.cancel();
  const clean = stripMarkdownForSpeech(text);
  if (!clean) return false;

  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.rate = Math.min(2, Math.max(0.5, Number(rate) || 1.0));
  utterance.pitch = Math.min(1.8, Math.max(0.6, Number(pitch) || 1.0));

  if (voiceName) {
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) => v.name === voiceName);
    if (match) utterance.voice = match;
  }

  utterance.onend = () => onEnd?.();
  utterance.onerror = (e) => onError?.(e);
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}
