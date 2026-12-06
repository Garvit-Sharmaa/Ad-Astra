import { useState, useRef, useEffect, useCallback } from 'react';
import { handleSymptomChat } from '../services/AIService';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  startVoiceInput,
  speakText,
  stopSpeaking,
  VoiceCaptureHandle,
} from '../services/voiceService';
import { ChatMessage, TriageResultData, View } from '../types';
import { useTranslation } from 'react-i18next';

interface SymptomCheckerProps {
  onBack: () => void;
  onAnalysisComplete: (result: TriageResultData) => void;
  onNavigate: (view: View) => void;
}

const EMERGENCY_KEYWORDS = [
  'chest pain',
  'heart attack',
  'stroke',
  'severe bleeding',
  'trouble breathing',
  'cannot breathe',
  "can't breathe",
  'unconscious',
  'seizure',
  'severe head injury',
  'coughing blood',
  'suicide',
  'kill myself',
  'passed out',
  'choking',
  // Hindi emergency keywords
  'सीने में दर्द',
  'दिल का दौरा',
  'सांस लेने में तकलीफ',
  'बेहोश',
  'खून की उल्टी',
  'आत्महत्या',
];

const NEGATION_PATTERN = /\b(no|not|without|don'?t have|never|denies)\s+(any\s+)?(chest pain|heart attack|stroke|severe bleeding|trouble breathing|seizure|coughing blood|choking)\b/i;
const BOOKING_INTENT_PATTERN = /\b(book\s+(an?\s+)?(opd\s+)?appointment|find\s+(a\s+)?hospital|schedule\s+(an?\s+)?appointment)\b/i;

const INITIAL_PROMPT = 'Hello, start our medical triage session.';
const CHAT_SESSION_KEY = 'symptomChatSession';

const hasEmergencySignal = (text: string): boolean => {
  const lower = text.toLowerCase();
  if (NEGATION_PATTERN.test(lower)) {
    const stripped = lower.replace(NEGATION_PATTERN, '');
    return EMERGENCY_KEYWORDS.some((kw) => stripped.includes(kw));
  }
  return EMERGENCY_KEYWORDS.some((kw) => lower.includes(kw));
};

const SymptomChecker = ({ onBack, onAnalysisComplete, onNavigate }: SymptomCheckerProps) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [chatHistory, setChatHistory] = useState<any[]>([]);
  const [isEmergency, setIsEmergency] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const voiceHandleRef = useRef<VoiceCaptureHandle | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const { t, i18n } = useTranslation();
  const canUseMic = isSpeechRecognitionSupported();
  const canSpeak = isSpeechSynthesisSupported();
  const messagesRef = useRef(messages);
  const chatHistoryRef = useRef(chatHistory);
  const isCompletedRef = useRef(false);
  const initCalledForLangRef = useRef<string | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    chatHistoryRef.current = chatHistory;
  }, [chatHistory]);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  }, []);

  useEffect(() => {
    return () => {
      voiceHandleRef.current?.stop();
      stopSpeaking();
      if (!isCompletedRef.current && messagesRef.current.length > 0) {
        sessionStorage.setItem(
          CHAT_SESSION_KEY,
          JSON.stringify({
            lang: i18n.language,
            messages: messagesRef.current,
            chatHistory: chatHistoryRef.current,
          })
        );
      }
    };
  }, [i18n.language]);

  const startFreshSession = useCallback(async () => {
    sessionStorage.removeItem(CHAT_SESSION_KEY);
    isCompletedRef.current = false;
    setMessages([]);
    setChatHistory([]);
    setSuggestions([]);
    setIsLoading(true);
    try {
      const initialResponse = await handleSymptomChat(INITIAL_PROMPT, i18n.language);
      if (initialResponse.text) {
        setMessages([{ sender: 'ai', text: initialResponse.text }]);
        setChatHistory([
          { role: 'user', parts: [{ text: INITIAL_PROMPT }] },
          { role: 'model', parts: [{ text: initialResponse.text }] },
        ]);
      }
      if (initialResponse.suggestions) {
        setSuggestions(initialResponse.suggestions);
      }
    } catch {
      setMessages([
        {
          sender: 'ai',
          text: 'Unable to connect to the triage service right now. Please check your connection and try again.',
        },
      ]);
    } finally {
      setIsLoading(false);
      scrollToBottom();
    }
  }, [i18n.language, scrollToBottom]);

  useEffect(() => {
    if (initCalledForLangRef.current === i18n.language) return;
    initCalledForLangRef.current = i18n.language;

    const saved = sessionStorage.getItem(CHAT_SESSION_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.lang === i18n.language && parsed.messages?.length > 0) {
          setMessages(parsed.messages);
          setChatHistory(parsed.chatHistory || []);
          setIsLoading(false);
          scrollToBottom();
          return;
        }
      } catch {
        sessionStorage.removeItem(CHAT_SESSION_KEY);
      }
    }

    startFreshSession();
  }, [i18n.language, scrollToBottom, startFreshSession]);

  const sendMessage = async (messageText: string) => {
    const trimmed = messageText.trim();
    if (!trimmed || isLoading) return;

    if (hasEmergencySignal(trimmed)) {
      setIsEmergency(true);
      setMessages((prev) => [...prev, { sender: 'user', text: trimmed }]);
      setInput('');
      return;
    }

    if (BOOKING_INTENT_PATTERN.test(trimmed)) {
      onNavigate(View.Booking);
      return;
    }

    setMessages((prev) => [...prev, { sender: 'user', text: trimmed }]);
    setInput('');
    setIsLoading(true);
    setSuggestions([]);
    scrollToBottom();

    try {
      const aiResponse = await handleSymptomChat(trimmed, i18n.language, chatHistory);

      if (aiResponse.isEmergency) {
        setIsEmergency(true);
        return;
      }

      if (aiResponse.triageResult) {
        isCompletedRef.current = true;
        sessionStorage.removeItem(CHAT_SESSION_KEY);
        onAnalysisComplete(aiResponse.triageResult);
      } else if (aiResponse.text) {
        setMessages((prev) => [...prev, { sender: 'ai', text: aiResponse.text! }]);
        setChatHistory((prev) => [
          ...prev,
          { role: 'user', parts: [{ text: trimmed }] },
          { role: 'model', parts: [{ text: aiResponse.text! }] },
        ]);
        if (aiResponse.suggestions) setSuggestions(aiResponse.suggestions);
        if (autoSpeak && canSpeak) {
          speakText(aiResponse.text, i18n.language);
        }
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : '';
      const isRateLimit =
        errMsg.toLowerCase().includes('rate limit') || errMsg.toLowerCase().includes('too many');
      const displayMsg = isRateLimit
        ? errMsg
        : 'Triage service is temporarily unavailable. Please try again.';
      setMessages((prev) => [...prev, { sender: 'ai', text: displayMsg }]);
    } finally {
      setIsLoading(false);
      scrollToBottom();
    }
  };

  if (isEmergency) {
    return (
      <div className="clinical-card border-2 border-red-600 overflow-hidden">
        <div className="bg-red-600 text-white px-6 py-4 flex items-center gap-3">
          <i className="fas fa-triangle-exclamation text-xl" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider opacity-90">
              Immediate Medical Attention Required
            </p>
            <h1 className="text-lg font-extrabold">Clinical Emergency Protocol</h1>
          </div>
        </div>

        <div className="p-6 sm:p-8 text-center space-y-6 bg-bg-secondary">
          <div className="w-16 h-16 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-600 flex items-center justify-center mx-auto">
            <i className="fas fa-ambulance text-3xl" />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="text-2xl font-extrabold text-text-primary">
              Seek Emergency Care Immediately
            </h2>
            <p className="text-sm text-text-secondary leading-relaxed">
              The symptoms you described may indicate an urgent or life-threatening condition. Do
              not rely on automated triage — contact emergency medical services or proceed to the
              nearest emergency department now.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto">
            <a
              href="tel:102"
              className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold text-base py-3.5 px-5 rounded-lg inline-flex items-center justify-center gap-2.5 transition-colors"
            >
              <i className="fas fa-phone-alt" />
              <span>Call 102 Ambulance</span>
            </a>
            <a
              href="tel:112"
              className="btn-secondary flex-1 py-3.5 text-sm inline-flex items-center justify-center gap-2"
            >
              <i className="fas fa-phone-volume text-red-600" />
              <span>Call 112 Helpline</span>
            </a>
          </div>

          <button
            type="button"
            onClick={() => setIsEmergency(false)}
            className="text-xs font-semibold text-text-tertiary hover:text-text-primary underline"
          >
            Entered by mistake — return to symptom intake
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="clinical-card flex flex-col h-[78vh] min-h-[520px] overflow-hidden">
      {/* Consultation Header */}
      <div className="px-5 py-3.5 border-b border-border-primary bg-bg-secondary flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-brand-tint text-brand-primary flex items-center justify-center">
            <i className="fas fa-stethoscope text-base" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-text-primary">
              {t('symptom_checker_title')}
            </h2>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <p className="text-text-tertiary text-[11px] font-medium">
                Guided Clinical Intake
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canSpeak && (
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopSpeaking();
                setAutoSpeak((prev) => !prev);
              }}
              title={autoSpeak ? 'Mute read-aloud' : 'Enable read-aloud'}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                autoSpeak
                  ? 'bg-brand-tint border-brand-primary/40 text-brand-primary'
                  : 'border-border-primary bg-bg-primary text-text-secondary hover:bg-bg-tertiary'
              }`}
            >
              <i className={`fas ${autoSpeak ? 'fa-volume-high' : 'fa-volume-xmark'} text-[11px]`} />
              <span className="hidden sm:inline">{autoSpeak ? 'Audio On' : 'Audio Off'}</span>
            </button>
          )}
          {messages.length > 1 && (
            <button
              type="button"
              onClick={startFreshSession}
              title="Start new intake"
              className="px-2.5 py-1.5 rounded-lg border border-border-primary bg-bg-primary hover:bg-bg-tertiary text-xs font-semibold text-text-secondary inline-flex items-center gap-1.5 transition-colors"
            >
              <i className="fas fa-rotate-right text-[11px]" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            aria-label="Close symptom intake"
            className="w-8 h-8 rounded-lg border border-border-primary bg-bg-primary hover:bg-bg-tertiary flex items-center justify-center text-text-secondary transition-colors"
          >
            <i className="fas fa-times text-xs" />
          </button>
        </div>
      </div>

      {/* Transcript Area */}
      <div className="flex-grow bg-bg-primary p-4 sm:p-5 overflow-y-auto space-y-4">
        {messages.map((msg, index) => (
          <div
            key={index}
            className={`flex items-start gap-2.5 ${
              msg.sender === 'user' ? 'justify-end' : 'justify-start'
            } animate-chat-bubble-in`}
          >
            {msg.sender === 'ai' && (
              <div className="w-7 h-7 rounded-md bg-brand-primary text-white flex items-center justify-center flex-shrink-0 mt-0.5 text-[11px]">
                <i className="fas fa-user-nurse" />
              </div>
            )}
            <div
              className={`px-4 py-3 rounded-xl max-w-[85%] sm:max-w-[75%] text-sm leading-relaxed ${
                msg.sender === 'user'
                  ? 'bg-brand-primary text-white rounded-br-sm font-medium'
                  : 'bg-bg-secondary text-text-primary rounded-bl-sm border border-border-primary shadow-sm'
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.text}</p>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-start gap-2.5 justify-start animate-fade-in">
            <div className="w-7 h-7 rounded-md bg-brand-primary text-white flex items-center justify-center flex-shrink-0 text-[11px]">
              <i className="fas fa-user-nurse" />
            </div>
            <div className="px-4 py-3 rounded-xl bg-bg-secondary rounded-bl-sm border border-border-primary text-text-tertiary">
              <div className="typing-indicator flex gap-1">
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Quick Replies & Input Bar */}
      <div className="flex-shrink-0 bg-bg-secondary border-t border-border-primary p-3 sm:p-4 space-y-2.5">
        {!isLoading && suggestions.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {suggestions.map((suggestion, index) => (
              <button
                type="button"
                key={index}
                onClick={() => sendMessage(suggestion)}
                className="flex-shrink-0 px-3 py-1.5 bg-brand-tint text-brand-primary font-semibold rounded-lg border border-brand-primary/25 hover:bg-brand-primary hover:text-white transition-colors text-xs whitespace-nowrap"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {voiceError && (
          <p className="text-[11px] text-amber-600 dark:text-amber-300 px-1">{voiceError}</p>
        )}

        <div className="flex items-center gap-2">
          {canUseMic && (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setVoiceError(null);
                if (isListening) {
                  voiceHandleRef.current?.stop();
                  setIsListening(false);
                  return;
                }
                setIsListening(true);
                voiceHandleRef.current = startVoiceInput(
                  i18n.language,
                  (transcript, isFinal) => {
                    setInput(transcript);
                    if (isFinal) setIsListening(false);
                  },
                  () => setIsListening(false),
                  (msg) => setVoiceError(msg)
                );
              }}
              aria-label={t('voice_input')}
              title={t('voice_input')}
              className={`px-3 py-2.5 rounded-lg border flex-shrink-0 text-sm inline-flex items-center justify-center transition-colors ${
                isListening
                  ? 'bg-red-600 border-red-600 text-white'
                  : 'bg-bg-primary border-border-primary text-text-secondary hover:border-brand-primary hover:text-brand-primary'
              }`}
            >
              <i className={`fas ${isListening ? 'fa-microphone-slash' : 'fa-microphone'} text-xs`} />
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder={isListening ? 'Listening...' : t('type_your_message')}
            className="input-base py-2.5 text-sm"
            disabled={isLoading}
          />
          <button
            type="button"
            onClick={() => sendMessage(input)}
            disabled={isLoading || !input.trim()}
            aria-label="Send message"
            className="btn-primary px-4 py-2.5 flex-shrink-0 text-sm inline-flex items-center justify-center"
          >
            <i className="fas fa-paper-plane text-xs" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default SymptomChecker;
