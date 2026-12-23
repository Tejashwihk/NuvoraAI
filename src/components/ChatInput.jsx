import React, { useRef, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUp,
  Square,
  Paperclip,
  Mic,
  MicOff,
  X,
  FileText,
  Loader2,
} from 'lucide-react';
import { formatBytes } from '../lib/format.js';
import { createSpeechRecognition, isSpeechRecognitionSupported } from '../lib/speech.js';
import { cn } from '../lib/utils.js';

export function ChatInput({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  attachments,
  uploading,
  onFilesSelected,
  onRemoveAttachment,
  onToast,
}) {
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const baseTextRef = useRef('');
  const [listening, setListening] = useState(false);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const stopVoice = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setListening(false);
  };

  const toggleVoice = () => {
    if (listening) {
      stopVoice();
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      onToast?.('Voice input is not supported in this browser. Try Chrome or Edge.', 'error');
      return;
    }
    baseTextRef.current = value ? `${value.trimEnd()} ` : '';
    const rec = createSpeechRecognition({
      onResult: ({ finalText, interimText }) => {
        if (finalText) {
          baseTextRef.current += `${finalText} `;
        }
        onChange((baseTextRef.current + interimText).trimStart());
      },
      onError: (err) => {
        if (err === 'not-allowed') {
          onToast?.('Microphone access was denied. Enable it in browser permissions.', 'error');
        } else if (err !== 'no-speech' && err !== 'aborted') {
          onToast?.(`Voice input error: ${err}`, 'error');
        }
        stopVoice();
      },
      onEnd: () => {
        setListening(false);
        recognitionRef.current = null;
      },
    });
    if (rec) {
      recognitionRef.current = rec;
      setListening(true);
      try {
        rec.start();
      } catch {
        stopVoice();
      }
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && !uploading && (value.trim() || attachments.length > 0)) {
        if (listening) stopVoice();
        onSend();
      }
    }
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) onFilesSelected(files);
    e.target.value = '';
  };

  const canSend = !isStreaming && !uploading && (value.trim().length > 0 || attachments.length > 0);

  return (
    <div className="shrink-0 bg-gradient-to-t from-[var(--bg-app)] via-[var(--bg-app)]/95 to-transparent px-4 pb-4 pt-3 sm:px-6 sm:pb-5">
      <div className="mx-auto max-w-[740px]">
        {/* Floating rounded glass composer */}
        <div className="myai-glass rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-input)] shadow-[0_8px_32px_rgba(15,23,42,0.06),0_1px_3px_rgba(15,23,42,0.04)] transition-all duration-200 focus-within:border-[var(--accent-border)] focus-within:shadow-[0_14px_40px_rgba(99,85,245,0.11),0_0_0_4px_rgba(99,85,245,0.06)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.42)] dark:focus-within:border-[var(--accent-border)] dark:focus-within:shadow-[0_14px_44px_rgba(0,0,0,0.5),0_0_0_3px_rgba(144,132,255,0.12)]">
          {/* Attachment chips */}
          <AnimatePresence initial={false}>
            {(attachments.length > 0 || uploading) && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden border-b border-[var(--border-subtle)]"
              >
                <div className="flex flex-wrap gap-2 px-3.5 py-2.5">
                  {attachments.map((att) => (
                    <motion.div
                      key={att.id}
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pl-1 pr-2 text-[12px] shadow-xs"
                    >
                      {att.kind === 'image' ? (
                        <img
                          src={att.url}
                          alt={att.originalName}
                          className="h-7 w-7 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                          <FileText className="h-3.5 w-3.5" />
                        </div>
                      )}
                      <div className="max-w-[160px]">
                        <div className="truncate font-medium text-[var(--text-primary)]">
                          {att.originalName}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)]">
                          {formatBytes(att.sizeBytes)}
                          {att.truncated ? ' · truncated' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveAttachment(att)}
                        aria-label={`Remove ${att.originalName}`}
                        className="rounded-md p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </motion.div>
                  ))}
                  {uploading && (
                    <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                      Reading file…
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Voice recording indicator */}
          <AnimatePresence>
            {listening && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--accent-soft)]"
              >
                <div className="flex items-center justify-between px-4 py-2 text-[12px] font-medium text-[var(--accent)]">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                    Listening… speak naturally
                  </span>
                  <button
                    type="button"
                    onClick={stopVoice}
                    className="rounded-md px-2 py-0.5 text-[11.5px] font-medium hover:bg-[var(--bg-surface)]/70"
                  >
                    Done
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Textarea */}
          <div className="px-4 pb-1 pt-3.5">
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={listening ? 'Listening…' : 'Ask NuvoraAi anything…'}
              aria-label="Message NuvoraAi"
              className="max-h-44 min-h-[28px] w-full resize-none bg-transparent text-[14.5px] leading-[1.6] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          {/* Bottom control toolbar */}
          <div className="flex items-center justify-between px-3 pb-2.5 pt-1">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.csv,.json,image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileChange}
                className="hidden"
              />
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isStreaming || uploading}
                title="Attach PDF, DOCX, TXT, or image"
                aria-label="Attach file"
                className="flex h-8.5 w-8.5 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <Paperclip className="h-4 w-4" />
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={toggleVoice}
                title={listening ? 'Stop voice input' : 'Voice input'}
                aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                className={cn(
                  'flex h-8.5 w-8.5 items-center justify-center rounded-xl transition-colors',
                  listening
                    ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </motion.button>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-muted)]/70 px-1.5 py-0.5 font-mono text-[10px]">
                  ↵
                </kbd>{' '}
                send ·{' '}
                <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-muted)]/70 px-1.5 py-0.5 font-mono text-[10px]">
                  ⇧↵
                </kbd>{' '}
                new line
              </span>

              {isStreaming ? (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.92 }}
                  type="button"
                  onClick={onStop}
                  title="Stop generating"
                  aria-label="Stop generating"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] shadow-sm transition-colors hover:bg-[var(--btn-primary-hover)]"
                >
                  <Square className="h-3 w-3 fill-current" />
                </motion.button>
              ) : (
                <motion.button
                  whileHover={canSend ? { scale: 1.06 } : undefined}
                  whileTap={canSend ? { scale: 0.92 } : undefined}
                  type="button"
                  onClick={() => {
                    if (listening) stopVoice();
                    onSend();
                  }}
                  disabled={!canSend}
                  title="Send message"
                  aria-label="Send message"
                  style={canSend ? { background: 'var(--accent-gradient)' } : undefined}
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-full transition-all',
                    canSend
                      ? 'text-white shadow-[0_6px_18px_rgba(99,85,245,0.34)]'
                      : 'cursor-not-allowed bg-[var(--bg-muted)] text-[var(--text-muted)] opacity-65'
                  )}
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                </motion.button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2.5 text-center text-[11px] text-[var(--text-muted)]">
          NuvoraAi can make mistakes. Verify important details and avoid sharing sensitive secrets.
        </p>
      </div>
    </div>
  );
}
