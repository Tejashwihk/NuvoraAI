import React, { useRef, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowDown } from 'lucide-react';
import { MessageBubble } from './MessageBubble.jsx';

export function MessageList({
  messages,
  streamingMessage,
  userName,
  speakingMessageId,
  onCopy,
  onSpeakToggle,
  onRegenerate,
  isBusy,
  fontSize = 'medium',
}) {
  const scrollRef = useRef(null);
  const bottomRef = useRef(null);
  const [showJump, setShowJump] = useState(false);
  const autoScrollRef = useRef(true);

  const fontSizeClass =
    fontSize === 'small'
      ? 'chat-font-small'
      : fontSize === 'large'
      ? 'chat-font-large'
      : 'chat-font-medium';

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 140;
    autoScrollRef.current = nearBottom;
    setShowJump(!nearBottom);
  };

  useEffect(() => {
    if (autoScrollRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: streamingMessage ? 'auto' : 'smooth' });
    }
  }, [messages.length, streamingMessage?.content]);

  const scrollToBottom = () => {
    autoScrollRef.current = true;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <div className="relative flex-1 overflow-hidden">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto px-4 pb-10 pt-6 sm:px-6"
      >
        <div className="mx-auto flex max-w-[740px] flex-col gap-7">
          {messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              userName={userName}
              isLastAssistant={!streamingMessage && msg.id === lastAssistantId}
              isStreaming={false}
              isSpeaking={speakingMessageId === msg.id}
              onCopy={onCopy}
              onSpeakToggle={onSpeakToggle}
              onRegenerate={onRegenerate}
              canRegenerate={!isBusy}
              fontSizeClass={fontSizeClass}
            />
          ))}

          {streamingMessage && (
            <MessageBubble
              message={streamingMessage}
              userName={userName}
              isLastAssistant={false}
              isStreaming={true}
              isSpeaking={false}
              onCopy={onCopy}
              onSpeakToggle={onSpeakToggle}
              onRegenerate={onRegenerate}
              canRegenerate={false}
              fontSizeClass={fontSizeClass}
            />
          )}

          <div ref={bottomRef} className="h-1" />
        </div>
      </div>

      <AnimatePresence>
        {showJump && (
          <motion.button
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="myai-glass absolute bottom-4 left-1/2 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3.5 text-[12px] font-medium text-[var(--text-secondary)] shadow-[0_6px_18px_rgba(15,23,42,0.08)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            <span>Jump to latest</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
