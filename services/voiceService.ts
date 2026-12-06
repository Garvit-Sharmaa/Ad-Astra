const LANG_LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  bn: 'bn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
};

export const getVoiceLocale = (langCode: string): string => {
  const base = (langCode || 'en').split('-')[0].toLowerCase();
  return LANG_LOCALE_MAP[base] || 'en-IN';
};

export const isSpeechRecognitionSupported = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
};

export const isSpeechSynthesisSupported = (): boolean => {
  if (typeof window === 'undefined') return false;
  return typeof window.speechSynthesis !== 'undefined';
};

export interface VoiceCaptureHandle {
  stop: () => void;
}

export const startVoiceInput = (
  langCode: string,
  onTranscript: (text: string, isFinal: boolean) => void,
  onEnd: () => void,
  onError: (msg: string) => void
): VoiceCaptureHandle | null => {
  const SpeechRecognitionCtor =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRecognitionCtor) {
    onError('Voice input is not supported in this browser.');
    return null;
  }

  try {
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = getVoiceLocale(langCode);
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      let transcript = '';
      let isFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
        if (event.results[i].isFinal) isFinal = true;
      }
      if (transcript.trim()) {
        onTranscript(transcript.trim(), isFinal);
      }
    };

    recognition.onerror = (event: any) => {
      if (event.error === 'not-allowed') {
        onError('Microphone access was denied.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        onError('Could not capture voice input. Please try again.');
      }
      onEnd();
    };

    recognition.onend = () => {
      onEnd();
    };

    recognition.start();
    return {
      stop: () => {
        try {
          recognition.stop();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    onError('Could not start voice recognition.');
    return null;
  }
};

export const speakText = (text: string, langCode: string, onEnd?: () => void) => {
  if (!isSpeechSynthesisSupported() || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const locale = getVoiceLocale(langCode);
    utterance.lang = locale;
    utterance.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(locale.split('-')[0].toLowerCase()));
    if (preferred) utterance.voice = preferred;

    if (onEnd) {
      utterance.onend = onEnd;
      utterance.onerror = onEnd;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    onEnd?.();
  }
};

export const stopSpeaking = () => {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
};
