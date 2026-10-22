/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Copy, Check, RotateCcw, Send, Volume2, VolumeX, Trash2 } from 'lucide-react';
import { marked } from 'marked';

type TabMode = 'professional' | 'casual' | 'grammar';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface HistoryItem {
  id: string;
  text: string;
  timestamp: string;
}

const MAX_HISTORY = 40;

function getStoredHistory(key: string): HistoryItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function persistHistory(key: string, items: HistoryItem[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(0, MAX_HISTORY)));
  } catch (err) {
    console.warn(`Failed to persist history for ${key}:`, err);
  }
}

function formatDate(isoStr: string): string {
  try {
    const d = new Date(isoStr);
    return (
      d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      }) +
      ' at ' +
      d.toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      })
    );
  } catch {
    return isoStr;
  }
}

// Memoized individual chat message to prevent re-parsing markdown on every keystroke
const ChatMessageItem = React.memo(({ msg }: { msg: ChatMessage }) => {
  const renderedHtml = useMemo(() => {
    if (msg.role === 'user') return '';
    try {
      const cleanContent = msg.content.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '');
      return marked.parse(cleanContent, { breaks: true, gfm: true }) as string;
    } catch {
      return msg.content;
    }
  }, [msg.content, msg.role]);

  return (
    <div className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-xl p-3 text-sm leading-relaxed ${
          msg.role === 'user' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-900'
        }`}
      >
        {msg.role === 'user' ? (
          <p className="whitespace-pre-wrap">{msg.content}</p>
        ) : (
          <div
            className="prose prose-sm max-w-none text-slate-900"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        )}
      </div>
    </div>
  );
});

export default function App() {
  const [activeTab, setActiveTab] = useState<TabMode>('professional');
  const [activeView, setActiveView] = useState<'output' | 'history'>('output');
  const [sourceText, setSourceText] = useState('');
  const [resultText, setResultText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasCopied, setHasCopied] = useState(false);
  const [copiedHistoryId, setCopiedHistoryId] = useState<string | null>(null);

  // Audio Read Aloud state
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [currentPlayingText, setCurrentPlayingText] = useState<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const audioAbortControllerRef = useRef<AbortController | null>(null);

  // In-flight process controllers
  const processAbortControllerRef = useRef<AbortController | null>(null);
  const chatAbortControllerRef = useRef<AbortController | null>(null);

  // Focus checkboxes
  const [structuralEngineering, setStructuralEngineering] = useState(false);
  const [phrasalVerbs, setPhrasalVerbs] = useState(false);
  const [slangFocus, setSlangFocus] = useState(false);

  // Persistent History (separated by mode)
  const [profHistory, setProfHistory] = useState<HistoryItem[]>(() =>
    getStoredHistory('english_assistant_history_professional')
  );
  const [casualHistory, setCasualHistory] = useState<HistoryItem[]>(() =>
    getStoredHistory('english_assistant_history_casual')
  );
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<HistoryItem | null>(null);

  // Grammar Coach state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);

  const currentHistory = activeTab === 'professional' ? profHistory : casualHistory;

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAudio();
      if (processAbortControllerRef.current) processAbortControllerRef.current.abort();
      if (chatAbortControllerRef.current) chatAbortControllerRef.current.abort();
    };
  }, []);

  // Auto-scroll chat smoothly only on message change or loading state
  useEffect(() => {
    if (activeTab === 'grammar') {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, isChatLoading, activeTab]);

  // Stop any active audio and cancel in-flight TTS requests
  const stopAudio = useCallback(() => {
    if (audioAbortControllerRef.current) {
      audioAbortControllerRef.current.abort();
      audioAbortControllerRef.current = null;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingAudio(false);
    setIsAudioLoading(false);
    setCurrentPlayingText(null);
  }, []);

  // Tab switch
  const handleSelectTab = useCallback(
    (tab: TabMode) => {
      stopAudio();
      setActiveTab(tab);
      setErrorMessage(null);
      setSelectedHistoryItem(null);
      if (tab === 'grammar') {
        setTimeout(() => chatInputRef.current?.focus(), 50);
      } else {
        setTimeout(() => textareaRef.current?.focus(), 50);
      }
    },
    [stopAudio]
  );

  // Keyboard shortcut (Ctrl/Cmd+Enter)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleProcess();
    }
  };

  // Process text transformation
  const handleProcess = async () => {
    if (isProcessing) return;
    const trimmed = sourceText.trim();
    if (!trimmed) return;

    stopAudio();
    setErrorMessage(null);
    setIsProcessing(true);

    if (processAbortControllerRef.current) {
      try {
        processAbortControllerRef.current.abort('SUPERSEDED');
      } catch {
        processAbortControllerRef.current.abort();
      }
    }
    const controller = new AbortController();
    processAbortControllerRef.current = controller;

    // 35 second timeout safeguard with explicit reason
    const timeoutId = setTimeout(() => {
      try {
        controller.abort('TIMEOUT');
      } catch {
        controller.abort();
      }
    }, 35000);

    const requestId = `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    try {
      const response = await fetch('/api/transform', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': requestId,
        },
        signal: controller.signal,
        body: JSON.stringify({
          mode: activeTab,
          text: trimmed,
          structuralEngineering: activeTab === 'professional' ? structuralEngineering : false,
          phrasalVerbs: activeTab === 'casual' ? phrasalVerbs : false,
          slangFocus: activeTab === 'casual' ? slangFocus : false,
        }),
      });

      clearTimeout(timeoutId);

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Server error processing text.');
      }

      setResultText(data.result);
      setActiveView('output');
      setSelectedHistoryItem(null);

      // Record successful output in persistent history
      if (data.result && typeof data.result === 'string') {
        const newEntry: HistoryItem = {
          id: Date.now().toString(),
          text: data.result,
          timestamp: new Date().toISOString(),
        };

        if (activeTab === 'professional') {
          setProfHistory((prev) => {
            const next = [newEntry, ...prev.filter((item) => item.id !== newEntry.id)].slice(0, MAX_HISTORY);
            persistHistory('english_assistant_history_professional', next);
            return next;
          });
        } else if (activeTab === 'casual') {
          setCasualHistory((prev) => {
            const next = [newEntry, ...prev.filter((item) => item.id !== newEntry.id)].slice(0, MAX_HISTORY);
            persistHistory('english_assistant_history_casual', next);
            return next;
          });
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError' || controller.signal.aborted) {
        const reason = (controller.signal as any).reason;
        if (reason === 'USER_CANCELLED' || reason === 'SUPERSEDED') {
          return;
        }
        if (reason === 'TIMEOUT') {
          setErrorMessage('Request timed out after 35 seconds. Please try again.');
          return;
        }
        return;
      }

      if (err.message && err.message.includes('Failed to fetch')) {
        setErrorMessage('Unable to connect to the server. Please check your network connection.');
        return;
      }

      setErrorMessage(err.message || 'An error occurred while processing text.');
    } finally {
      clearTimeout(timeoutId);
      setIsProcessing(false);
      if (processAbortControllerRef.current === controller) {
        processAbortControllerRef.current = null;
      }
    }
  };

  // Improved natural Read Aloud with neural TTS and natural voice fallback
  const handlePronounceText = async (textToPlay: string) => {
    if (!textToPlay || !textToPlay.trim()) return;

    if (isPlayingAudio && currentPlayingText === textToPlay) {
      stopAudio();
      return;
    }

    stopAudio();
    setCurrentPlayingText(textToPlay);
    setIsAudioLoading(true);

    const controller = new AbortController();
    audioAbortControllerRef.current = controller;

    try {
      // 1. Try server-side neural TTS for studio-quality human voice
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: textToPlay.trim(),
          voice: activeTab === 'professional' ? 'Kore' : 'Aoede',
        }),
      });

      if (response.ok && !controller.signal.aborted) {
        const data = await response.json();
        if (data.audioData && !controller.signal.aborted) {
          const audio = new Audio(`data:${data.format || 'audio/wav'};base64,${data.audioData}`);
          audioPlayerRef.current = audio;

          audio.onended = () => {
            setIsPlayingAudio(false);
            setCurrentPlayingText(null);
            audioPlayerRef.current = null;
          };
          audio.onerror = () => {
            setIsPlayingAudio(false);
            setCurrentPlayingText(null);
            audioPlayerRef.current = null;
          };

          await audio.play();
          if (!controller.signal.aborted) {
            setIsAudioLoading(false);
            setIsPlayingAudio(true);
            return;
          }
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return; // User clicked stop or changed playback
      }
    }

    // 2. Enhanced Browser Speech Synthesis Fallback
    if (controller.signal.aborted) return;
    setIsAudioLoading(false);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(textToPlay.trim());

      const voices = window.speechSynthesis.getVoices();
      const bestVoice = voices
        .filter((v) => v.lang.startsWith('en'))
        .sort((a, b) => {
          const score = (v: SpeechSynthesisVoice) => {
            let s = 0;
            const name = v.name.toLowerCase();
            if (name.includes('natural') || name.includes('online')) s += 10;
            if (name.includes('premium') || name.includes('enhanced')) s += 8;
            if (name.includes('google') || name.includes('siri')) s += 6;
            if (name.includes('samantha') || name.includes('daniel') || name.includes('karen')) s += 4;
            if (v.lang.startsWith('en-US') || v.lang.startsWith('en-GB') || v.lang.startsWith('en-AU')) s += 2;
            return s;
          };
          return score(b) - score(a);
        })[0];

      if (bestVoice) {
        utterance.voice = bestVoice;
      }
      utterance.rate = 0.95;

      utterance.onstart = () => setIsPlayingAudio(true);
      utterance.onend = () => {
        setIsPlayingAudio(false);
        setCurrentPlayingText(null);
      };
      utterance.onerror = () => {
        setIsPlayingAudio(false);
        setCurrentPlayingText(null);
      };

      window.speechSynthesis.speak(utterance);
    }
  };

  // Copy result
  const handleCopy = async () => {
    if (!resultText) return;
    try {
      await navigator.clipboard.writeText(resultText);
      setHasCopied(true);
      setTimeout(() => setHasCopied(false), 2000);
    } catch {
      setErrorMessage('Failed to copy to clipboard.');
    }
  };

  // Copy specific history item
  const handleCopyHistory = async (text: string, id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedHistoryId(id);
      setTimeout(() => setCopiedHistoryId(null), 2000);
    } catch {
      setErrorMessage('Failed to copy to clipboard.');
    }
  };

  // Delete history item
  const handleDeleteHistoryItem = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    stopAudio();

    if (activeTab === 'professional') {
      setProfHistory((prev) => {
        const next = prev.filter((item) => item.id !== id);
        persistHistory('english_assistant_history_professional', next);
        return next;
      });
    } else if (activeTab === 'casual') {
      setCasualHistory((prev) => {
        const next = prev.filter((item) => item.id !== id);
        persistHistory('english_assistant_history_casual', next);
        return next;
      });
    }

    if (selectedHistoryItem?.id === id) {
      setSelectedHistoryItem(null);
    }
  };

  // Clear inputs and output
  const handleClear = () => {
    stopAudio();
    if (processAbortControllerRef.current) {
      try {
        processAbortControllerRef.current.abort('USER_CANCELLED');
      } catch {
        processAbortControllerRef.current.abort();
      }
    }
    setSourceText('');
    setResultText('');
    setErrorMessage(null);
    textareaRef.current?.focus();
  };

  // Chatbot submission
  const handleChatSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isChatLoading) return;
    const trimmed = chatInput.trim();
    if (!trimmed) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: trimmed,
    };

    const newMessages = [...chatMessages, userMessage];
    setChatMessages(newMessages);
    setChatInput('');
    setIsChatLoading(true);
    setErrorMessage(null);

    if (chatAbortControllerRef.current) {
      try {
        chatAbortControllerRef.current.abort('SUPERSEDED');
      } catch {
        chatAbortControllerRef.current.abort();
      }
    }
    const controller = new AbortController();
    chatAbortControllerRef.current = controller;

    // 35 second timeout safeguard with explicit reason
    const timeoutId = setTimeout(() => {
      try {
        controller.abort('TIMEOUT');
      } catch {
        controller.abort();
      }
    }, 35000);

    const requestId = `chat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    try {
      const payloadMessages = newMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const response = await fetch('/api/grammar-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': requestId,
        },
        signal: controller.signal,
        body: JSON.stringify({ messages: payloadMessages }),
      });

      clearTimeout(timeoutId);

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error contacting Grammar Coach.');
      }

      const botMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: data.reply,
      };

      setChatMessages([...newMessages, botMessage]);
    } catch (err: any) {
      if (err.name === 'AbortError' || controller.signal.aborted) {
        const reason = (controller.signal as any).reason;
        if (reason === 'USER_CANCELLED' || reason === 'SUPERSEDED') {
          return;
        }
        if (reason === 'TIMEOUT') {
          setErrorMessage('Grammar Coach request timed out after 35 seconds. Please try again.');
          return;
        }
        return;
      }

      if (err.message && err.message.includes('Failed to fetch')) {
        setErrorMessage('Unable to connect to the server. Please check your network connection.');
        return;
      }

      setErrorMessage(err.message || 'Error processing grammar question.');
    } finally {
      clearTimeout(timeoutId);
      setIsChatLoading(false);
      if (chatAbortControllerRef.current === controller) {
        chatAbortControllerRef.current = null;
      }
    }
  };

  const handleChatKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleChatSubmit();
    }
  };

  const handleClearChat = () => {
    if (chatAbortControllerRef.current) {
      try {
        chatAbortControllerRef.current.abort('USER_CANCELLED');
      } catch {
        chatAbortControllerRef.current.abort();
      }
    }
    setChatMessages([]);
    setErrorMessage(null);
    chatInputRef.current?.focus();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <h1 className="text-base font-semibold tracking-tight text-slate-900">
            My English Assistant
          </h1>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-3xl mx-auto px-4 py-6">
        {/* Main Tabs */}
        <div className="bg-slate-200/80 p-1 rounded-xl flex gap-1 mb-6">
          <button
            onClick={() => handleSelectTab('professional')}
            className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'professional'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            Professional
          </button>
          <button
            onClick={() => handleSelectTab('casual')}
            className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'casual'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            Casual
          </button>
          <button
            onClick={() => handleSelectTab('grammar')}
            className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'grammar'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            Grammar
          </button>
        </div>

        {/* Error Notice */}
        {errorMessage && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between">
            <span>{errorMessage}</span>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-red-500 hover:text-red-700 font-bold ml-2 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Professional & Casual Tabs */}
        {activeTab !== 'grammar' && (
          <div className="space-y-4">
            {/* Options Checkboxes */}
            {activeTab === 'professional' && (
              <div className="p-3 bg-white border border-slate-200 rounded-xl">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={structuralEngineering}
                    onChange={(e) => setStructuralEngineering(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>Structural Engineering</span>
                </label>
              </div>
            )}

            {activeTab === 'casual' && (
              <div className="p-3 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row gap-3">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer select-none flex-1">
                  <input
                    type="checkbox"
                    checked={phrasalVerbs}
                    onChange={(e) => setPhrasalVerbs(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>Phrasal Verb Focus</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer select-none flex-1">
                  <input
                    type="checkbox"
                    checked={slangFocus}
                    onChange={(e) => setSlangFocus(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>Slang Focus</span>
                </label>
              </div>
            )}

            {/* Input Textarea */}
            <div className="bg-white border border-slate-200 rounded-xl p-3 focus-within:border-slate-400 focus-within:ring-1 focus-within:ring-slate-400 transition-all">
              <textarea
                ref={textareaRef}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Enter text..."
                rows={5}
                disabled={isProcessing}
                className="w-full text-sm leading-relaxed text-slate-900 placeholder-slate-400 resize-y outline-none bg-transparent disabled:opacity-60"
              />
              <div className="pt-2 flex items-center justify-between border-t border-slate-100 mt-2">
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={!sourceText && !resultText}
                  className="text-xs text-slate-500 hover:text-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>

                <button
                  type="button"
                  onClick={handleProcess}
                  disabled={isProcessing || !sourceText.trim()}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    isProcessing || !sourceText.trim()
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  {isProcessing ? 'Processing...' : 'Process'}
                </button>
              </div>
            </div>

            {/* Output & History Area */}
            {(resultText || currentHistory.length > 0) && (
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100">
                  {/* Output and History Tabs */}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        setActiveView('output');
                        setSelectedHistoryItem(null);
                      }}
                      className={`text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                        activeView === 'output'
                          ? 'text-slate-900 border-b-2 border-slate-900 pb-0.5'
                          : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      Output
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        setActiveView('history');
                      }}
                      className={`text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                        activeView === 'history'
                          ? 'text-slate-900 border-b-2 border-slate-900 pb-0.5'
                          : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      History {currentHistory.length > 0 && `(${currentHistory.length})`}
                    </button>
                  </div>

                  {/* Actions in Output View */}
                  {activeView === 'output' && resultText && (
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => handlePronounceText(resultText)}
                        disabled={isAudioLoading}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                        title={isPlayingAudio && currentPlayingText === resultText ? 'Stop' : 'Read Aloud'}
                      >
                        {isAudioLoading && currentPlayingText === resultText ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                            <span className="text-blue-700">Loading...</span>
                          </>
                        ) : isPlayingAudio && currentPlayingText === resultText ? (
                          <>
                            <VolumeX className="w-3.5 h-3.5 text-blue-600" />
                            <span className="text-blue-700">Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Read Aloud</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        {hasCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopAudio();
                          setResultText('');
                        }}
                        className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        Clear Output
                      </button>
                    </div>
                  )}

                  {/* Actions in History View when viewing item */}
                  {activeView === 'history' && selectedHistoryItem && (
                    <button
                      type="button"
                      onClick={() => setSelectedHistoryItem(null)}
                      className="text-xs text-blue-600 hover:text-blue-800 font-medium px-2 py-0.5 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Back to List
                    </button>
                  )}
                </div>

                {/* View 1: Current Output */}
                {activeView === 'output' && (
                  <div>
                    {resultText ? (
                      <div className="text-sm leading-relaxed text-slate-900 whitespace-pre-wrap select-text">
                        {resultText}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 py-3 text-center">
                        No current output. Enter text above and click Process.
                      </div>
                    )}
                  </div>
                )}

                {/* View 2: History List & Selected Item */}
                {activeView === 'history' && (
                  <div>
                    {selectedHistoryItem ? (
                      /* Full View of Selected History Item */
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-100">
                          <span>{formatDate(selectedHistoryItem.timestamp)}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePronounceText(selectedHistoryItem.text)}
                              disabled={isAudioLoading}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isAudioLoading && currentPlayingText === selectedHistoryItem.text ? (
                                <span className="text-blue-600">Loading...</span>
                              ) : isPlayingAudio && currentPlayingText === selectedHistoryItem.text ? (
                                <>
                                  <VolumeX className="w-3.5 h-3.5 text-blue-600" />
                                  <span className="text-blue-700">Stop</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5" />
                                  <span>Read Aloud</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleCopyHistory(selectedHistoryItem.text, selectedHistoryItem.id, e)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              {copiedHistoryId === selectedHistoryItem.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-emerald-700">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleDeleteHistoryItem(selectedHistoryItem.id, e)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                        <div className="text-sm leading-relaxed text-slate-900 whitespace-pre-wrap select-text">
                          {selectedHistoryItem.text}
                        </div>
                      </div>
                    ) : currentHistory.length === 0 ? (
                      <div className="text-xs text-slate-400 py-4 text-center">
                        No history entries yet. Successful outputs will be saved here automatically.
                      </div>
                    ) : (
                      /* List of Previous Outputs */
                      <div className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto">
                        {currentHistory.map((item) => (
                          <div
                            key={item.id}
                            onClick={() => setSelectedHistoryItem(item)}
                            className="py-2.5 px-2 hover:bg-slate-50/80 rounded-lg transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                          >
                            <div className="flex-1 pr-2">
                              <span className="text-[11px] font-medium text-slate-400 block mb-0.5">
                                {formatDate(item.timestamp)}
                              </span>
                              <p className="text-xs text-slate-800 line-clamp-2 leading-relaxed">
                                {item.text}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePronounceText(item.text);
                                }}
                                disabled={isAudioLoading}
                                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                                title="Read Aloud"
                              >
                                {isPlayingAudio && currentPlayingText === item.text ? (
                                  <VolumeX className="w-3.5 h-3.5 text-blue-600" />
                                ) : (
                                  <Volume2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleCopyHistory(item.text, item.id, e)}
                                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition-colors cursor-pointer"
                                title="Copy"
                              >
                                {copiedHistoryId === item.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteHistoryItem(item.id, e)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Grammar Tab */}
        {activeTab === 'grammar' && (
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[560px]">
            {/* Conversation Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {chatMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400 text-center">
                  Ask a grammar question or paste a sentence to analyze.
                </div>
              ) : (
                chatMessages.map((msg) => <ChatMessageItem key={msg.id} msg={msg} />)
              )}

              {isChatLoading && (
                <div className="flex justify-start">
                  <div className="bg-slate-100 text-slate-500 text-xs rounded-xl px-3 py-2 animate-pulse">
                    Thinking...
                  </div>
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Input Area */}
            <div className="p-3 border-t border-slate-200 bg-white rounded-b-xl">
              <form onSubmit={handleChatSubmit} className="flex gap-2">
                <textarea
                  ref={chatInputRef}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={handleChatKeyDown}
                  placeholder="Type a grammar question..."
                  rows={2}
                  disabled={isChatLoading}
                  className="flex-1 p-2.5 rounded-lg border border-slate-300 focus:border-slate-500 text-sm text-slate-900 placeholder-slate-400 resize-none outline-none disabled:bg-slate-50"
                />
                <div className="flex flex-col justify-between gap-1.5 shrink-0">
                  <button
                    type="submit"
                    disabled={isChatLoading || !chatInput.trim()}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isChatLoading || !chatInput.trim()
                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    <span>Send</span>
                    <Send className="w-3.5 h-3.5" />
                  </button>
                  {chatMessages.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearChat}
                      disabled={isChatLoading}
                      className="text-[11px] text-slate-400 hover:text-slate-700 py-0.5 text-center cursor-pointer disabled:opacity-40"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
