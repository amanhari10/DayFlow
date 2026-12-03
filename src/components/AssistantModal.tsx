/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send, Sparkles, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CurrencyCode } from '../types';
import { formatCurrency } from '../utils/currency';
import {
  answerAssistantQuestion,
  AssistantCommand,
  isAssistantConfirmation,
  parseAssistantCommand,
  summarizeAssistantCommand,
} from '../utils/assistant';

interface AssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
}

interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike extends ArrayLike<SpeechAlternativeLike> {}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((event: Event) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

const INITIAL_MESSAGE: ChatMessage = {
  id: 'assistant-welcome',
  role: 'assistant',
  text: 'Hi! I can add tasks, meetings, meals, and expenses, and answer questions about your day. Try “What are my meals today?”',
};

const SUGGESTIONS = [
  'What are my meals today?',
  'What tasks are due today?',
  'What is on my schedule today?',
];

function messageId(): string {
  return `assistant-message-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function commandDescription(command: AssistantCommand, currency: CurrencyCode): string {
  switch (command.type) {
    case 'task':
      return `Created task: ${command.title}.`;
    case 'event':
      return `Scheduled meeting/event: ${command.title}.`;
    case 'meal':
      return `Added ${command.dishName} to your meal plan.`;
    case 'expense':
      return `Recorded ${command.description} for ${formatCurrency(command.amount, currency)}.`;
  }
}

export const AssistantModal: React.FC<AssistantModalProps> = ({ isOpen, onClose }) => {
  const {
    tasks,
    events,
    mealPlans,
    expenses,
    settings,
    updateSettings,
    addTask,
    addEvent,
    addMeal,
    addExpense,
  } = useApp();

  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [draft, setDraft] = useState('');
  const [pendingCommand, setPendingCommand] = useState<AssistantCommand | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
    else {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      setIsListening(false);
    }
  }, [isOpen]);

  useEffect(() => {
    const container = messagesRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const appendMessage = (role: ChatMessage['role'], text: string) => {
    setMessages((previous) => [...previous, { id: messageId(), role, text }]);
  };

  const saveCommand = async (command: AssistantCommand) => {
    setPendingCommand(null);
    setIsSaving(true);
    try {
      switch (command.type) {
        case 'task':
          await addTask({
            title: command.title,
            description: '',
            dueDate: command.dueDate,
            priority: command.priority,
            status: 'todo',
            category: 'Work',
            tags: [],
            subtasks: [],
            recurrence: 'none',
            reminder: false,
            reminderMode: 'none',
          });
          break;
        case 'event':
          await addEvent({
            title: command.title,
            date: command.date,
            endDate: command.endDate,
            startTime: command.startTime,
            endTime: command.endTime,
            allDay: false,
            category: command.category,
            reminder: true,
            recurrence: 'none',
          });
          break;
        case 'meal':
          await addMeal({
            date: command.date,
            mealType: command.mealType,
            dishName: command.dishName,
            calories: command.calories,
            groceriesNeeded: [],
          });
          break;
        case 'expense':
          await addExpense({
            description: command.description,
            amount: command.amount,
            type: 'expense',
            category: command.category,
            date: command.date,
          });
          break;
      }
      appendMessage('assistant', commandDescription(command, settings.currency));
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unknown storage error';
      appendMessage('assistant', `I couldn't save that entry: ${detail}`);
    } finally {
      setIsSaving(false);
    }
  };

  const submitText = async (text: string) => {
    const normalized = text.trim();
    if (!normalized || isSaving) return;

    setDraft('');
    setVoiceError('');
    appendMessage('user', normalized);

    if (pendingCommand) {
      const confirmation = isAssistantConfirmation(normalized);
      if (confirmation === true) {
        await saveCommand(pendingCommand);
      } else if (confirmation === false) {
        setPendingCommand(null);
        appendMessage('assistant', 'Okay, I cancelled that. Nothing was saved.');
      } else {
        appendMessage('assistant', 'Please reply “confirm” to save it or “cancel” to discard it.');
      }
      return;
    }

    const answer = answerAssistantQuestion(normalized, {
      tasks,
      events,
      mealPlans,
      expenses,
      currency: settings.currency,
    });
    if (answer) {
      appendMessage('assistant', answer);
      return;
    }

    const parsed = parseAssistantCommand(normalized, settings.defaultTaskPriority);
    if (parsed?.type === 'clarification') {
      appendMessage('assistant', parsed.message);
      return;
    }
    if (parsed?.type === 'command') {
      if (settings.assistantConfirmBeforeCreate) {
        setPendingCommand(parsed.command);
        appendMessage(
          'assistant',
          `${summarizeAssistantCommand(parsed.command, settings.currency)} Reply “confirm” to save or “cancel” to discard.`
        );
      } else {
        await saveCommand(parsed.command);
      }
      return;
    }

    appendMessage(
      'assistant',
      'I can help with tasks, meetings, meals, and expenses, and answer questions about today’s meals, schedule, tasks, and spending. Try one of the examples below.'
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void submitText(draft);
  };

  const startVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError('Voice input is not supported in this browser. You can still type your request.');
      return;
    }

    setVoiceError('');
    const recognition = new Recognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();
      if (transcript) setDraft((current) => `${current.trim()} ${transcript}`.trim());
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error !== 'aborted') {
        setVoiceError(event.error === 'not-allowed'
          ? 'Microphone access was blocked. Allow microphone access in your browser to use voice input.'
          : `Voice input failed (${event.error}). You can type your request instead.`);
      }
    };
    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;

    try {
      recognition.start();
      setIsListening(true);
    } catch (error) {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceError(error instanceof Error ? error.message : 'Unable to start voice input.');
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Close DayFlow Assistant"
        className="fixed inset-0 z-40 cursor-default bg-black/35"
        onClick={onClose}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="dayflow-assistant-title"
        className="fixed inset-x-2 top-[4.5rem] bottom-2 z-50 flex flex-col overflow-hidden rounded-2xl border border-theme bg-modal-theme text-primary-theme shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[min(28rem,calc(100vw-2rem))]"
      >
        <header className="flex items-center justify-between border-b border-theme px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-light-theme text-accent-theme">
              <Bot className="h-5 w-5" />
            </span>
            <div>
              <h2 id="dayflow-assistant-title" className="text-sm font-bold">DayFlow Assistant</h2>
              <p className="text-[11px] text-secondary-theme">Local data assistant</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-secondary-theme transition-colors hover:bg-card-hover hover:text-primary-theme"
            aria-label="Close assistant"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div ref={messagesRef} role="log" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((message) => (
            <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  message.role === 'user'
                    ? 'rounded-br-md bg-accent-theme text-white'
                    : 'rounded-bl-md border border-theme bg-card-theme text-primary-theme'
                }`}
              >
                {message.text}
              </div>
            </div>
          ))}
          {messages.length === 1 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void submitText(suggestion)}
                  className="rounded-full border border-theme bg-secondary-theme px-3 py-1.5 text-xs text-secondary-theme transition-colors hover:border-accent-theme hover:text-primary-theme"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-theme p-3">
          {voiceError && <p role="status" className="mb-2 px-1 text-xs text-amber-500">{voiceError}</p>}
          <label className="mb-3 flex cursor-pointer items-center gap-2 px-1 text-xs text-secondary-theme">
            <input
              type="checkbox"
              checked={settings.assistantConfirmBeforeCreate}
              onChange={(event) => void updateSettings({ assistantConfirmBeforeCreate: event.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent-color)]"
            />
            Ask before saving new entries
          </label>
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask or add something…"
              aria-label="Message the DayFlow Assistant"
              disabled={isSaving}
              className="min-w-0 flex-1 rounded-xl border border-theme bg-input-theme px-3.5 py-2.5 text-sm text-primary-theme outline-none transition-colors placeholder:text-muted-theme focus:border-accent-theme"
            />
            <button
              type="button"
              onClick={startVoiceInput}
              disabled={isSaving}
              className={`rounded-xl border p-2.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isListening
                  ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                  : 'border-theme text-secondary-theme hover:border-accent-theme hover:text-accent-theme'
              }`}
              title={isListening ? 'Stop voice input' : 'Use voice input'}
              aria-label={isListening ? 'Stop voice input' : 'Use voice input'}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="submit"
              disabled={!draft.trim() || isSaving}
              className="rounded-xl bg-accent-theme p-2.5 text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Send message"
            >
              {isSaving ? <Sparkles className="h-4 w-4 animate-pulse" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
          <p className="mt-2 px-1 text-[10px] text-muted-theme">
            Uses your saved DayFlow data. Voice recognition depends on browser support and permissions and may use your browser’s speech service.
          </p>
        </div>
      </section>
    </>
  );
};
