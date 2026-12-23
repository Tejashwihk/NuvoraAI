import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Copy,
  Check,
  Volume2,
  Square,
  RotateCcw,
  FileText,
  AlertCircle,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo.jsx';
import { MarkdownContent } from './MarkdownContent.jsx';
import { TextShimmer } from './motion/TextShimmer.jsx';
import { formatBytes, formatRelativeTime } from '../lib/format.js';
import { cn } from '../lib/utils.js';

export function MessageBubble({
  message,
  isLastAssistant,
  isStreaming,
  isSpeaking,
  onCopy,
  onSpeakToggle,
  onRegenerate,
  canRegenerate,
  fontSizeClass,
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = async () => {
    await onCopy(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col items-end"
      >
        {/* Attachments */}
        {message.attachments?.length > 0 && (
          <div className="mb-2 flex flex-wrap justify-end gap-2">
            {message.attachments.map((att) =>
              att.kind === 'image' ? (
                <a
                  key={att.id}
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-opacity hover:opacity-90"
                >
                  <img
                    src={att.url}
                    alt={att.originalName}
                    className="max-h-56 max-w-xs object-cover"
                  />
                </a>
              ) : (
                <a
                  key={att.id}
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[12px] transition-colors hover:border-[var(--border-strong)]"
                >
                  <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  <div className="min-w-0">
                    <div className="max-w-[200px] truncate font-medium text-[var(--text-primary)]">
                      {att.originalName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {formatBytes(att.sizeBytes)}
                    </div>
                  </div>
                </a>
              )
            )}
          </div>
        )}

        {message.content && (
          <div
            className={cn(
              'max-w-[88%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-md border border-[var(--bubble-user-border)] bg-[var(--bubble-user-bg)] px-4 py-2.5 text-[var(--text-primary)] shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:max-w-[72%]',
              fontSizeClass
            )}
          >
            {message.content}
          </div>
        )}

        {message.createdAt && (
          <span className="mt-1 px-0.5 text-[11px] tabular-nums text-[var(--text-muted)]">
            {formatRelativeTime(message.createdAt)}
          </span>
        )}
      </motion.div>
    );
  }

  // Editorial assistant layout — clean prose directly on canvas (no noisy box)
  const hasContent = Boolean(message.content && message.content.trim().length > 0);
  const showThinking = isStreaming && !hasContent;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="group flex items-start gap-3.5"
    >
      <div className="mt-0.5 shrink-0">
        <BrandLogo size={26} thinking={isStreaming} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            NuvoraAi
          </span>
          {message.model && (
            <span className="rounded-md bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
              {message.model}
            </span>
          )}
          {!isStreaming && message.createdAt && (
            <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
              {formatRelativeTime(message.createdAt)}
            </span>
          )}
        </div>

        <div className={fontSizeClass}>
          {showThinking ? (
            <div
              className="inline-flex items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 shadow-[0_2px_10px_rgba(99,85,245,0.06)]"
              aria-label="NuvoraAi is thinking"
            >
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="thinking-dot h-1.5 w-1.5 rounded-full bg-[#6d5dfc]" />
                <span className="thinking-dot h-1.5 w-1.5 rounded-full bg-[#4f46e5]" />
                <span className="thinking-dot h-1.5 w-1.5 rounded-full bg-[#2563eb]" />
              </span>
              <TextShimmer className="text-[12.5px] font-medium">Thinking…</TextShimmer>
            </div>
          ) : (
            <>
              {hasContent && (
                <MarkdownContent content={message.content} streaming={isStreaming} />
              )}
              {message.error && (
                <div
                  role="alert"
                  className={cn(
                    'flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300',
                    hasContent && 'mt-3'
                  )}
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="leading-relaxed">{message.error}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Quiet inline action bar */}
        {!isStreaming && (hasContent || message.error) && (
          <div className="mt-2 flex flex-wrap items-center gap-0.5 -ml-1.5">
            {hasContent && (
              <>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSpeakToggle(message)}
                  className={cn(
                    'flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors',
                    isSpeaking
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {isSpeaking ? (
                    <>
                      <Square className="h-3 w-3 fill-current" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Read aloud</span>
                    </>
                  )}
                </button>
              </>
            )}

            {canRegenerate && isLastAssistant && (
              <button
                type="button"
                onClick={() => onRegenerate(message)}
                className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
