import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  PanelLeft,
  Download,
  Sun,
  Moon,
  FileText,
  FileJson,
  ChevronDown,
  Check,
  Trash2,
  AlertCircle,
  Brain,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import { triggerDownload } from '../lib/format.js';
import { cn } from '../lib/utils.js';

export function ChatHeader({
  sidebarOpen,
  onToggleSidebar,
  conversation,
  models,
  selectedModel,
  onModelChange,
  aiConfigured,
  memoryCount,
  onOpenMemory,
  onOpenSettings,
  onRequestDeleteChat,
}) {
  const { isDark, toggleTheme } = useTheme();
  const [exportOpen, setExportOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const exportRef = useRef(null);
  const modelRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (exportRef.current && !exportRef.current.contains(e.target)) setExportOpen(false);
      if (modelRef.current && !modelRef.current.contains(e.target)) setModelOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') {
        setExportOpen(false);
        setModelOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  const currentModelObj = models?.find((m) => m.id === selectedModel);

  return (
    <header className="myai-glass sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)]/85 px-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          title="Toggle sidebar"
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]',
            sidebarOpen ? 'lg:hidden' : ''
          )}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        {/* Model selector */}
        <div className="relative" ref={modelRef}>
          <button
            type="button"
            onClick={() => setModelOpen((o) => !o)}
            className="flex h-8.5 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[12.5px] font-medium text-[var(--text-primary)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all hover:border-[var(--accent-border)]"
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: 'var(--accent-gradient)' }}
            />
            <span className="max-w-[140px] truncate sm:max-w-none">
              {currentModelObj?.label || selectedModel || 'Gemini 3.5 Flash Lite'}
            </span>
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150',
                modelOpen && 'rotate-180'
              )}
            />
          </button>

          <AnimatePresence>
            {modelOpen && (
              <motion.div
                initial={{ opacity: 0, y: 4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 2, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                className="absolute left-0 top-full z-30 mt-2 w-[280px] origin-top-left rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 shadow-[0_18px_45px_rgba(35,45,85,0.14)] dark:shadow-[0_18px_45px_rgba(0,0,0,0.45)]"
              >
                <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  Model
                </div>
                {(models || []).map((m) => {
                  const active = m.id === selectedModel;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onModelChange(m.id);
                        setModelOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-start justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                        active ? 'bg-[var(--bg-muted)]' : 'hover:bg-[var(--bg-muted)]/60'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-primary)]">
                          {m.label}
                        </div>
                        <div className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-muted)]">
                          {m.description}
                        </div>
                      </div>
                      {active && (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      )}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {conversation?.title && (
          <>
            <span className="hidden h-3.5 w-px bg-[var(--border-subtle)] md:inline-block" />
              <span className="hidden max-w-[280px] truncate text-[13px] font-medium text-[var(--text-muted)] md:inline">
              {conversation.title}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-1">
        {!aiConfigured && (
          <button
            type="button"
            onClick={() => onOpenSettings('preferences')}
            className="flex h-8 items-center gap-1.5 rounded-md border border-amber-300/70 bg-amber-50 px-2.5 text-[12px] font-medium text-amber-800 transition-colors hover:bg-amber-100/80 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
            title="Configure GEMINI_API_KEY in backend .env"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">API key needed</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenMemory}
          className="hidden h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] sm:flex"
          title="View personal memory"
        >
          <Brain className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span className="font-mono text-[11.5px] tabular-nums">{memoryCount}</span>
        </button>

        {conversation?.id && (
          <>
            <div className="relative" ref={exportRef}>
              <button
                type="button"
                onClick={() => setExportOpen((o) => !o)}
                aria-label="Export conversation"
                title="Export conversation"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
              >
                <Download className="h-4 w-4" />
              </button>

              <AnimatePresence>
                {exportOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 4, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 2, scale: 0.98 }}
                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute right-0 top-full z-30 mt-1.5 w-48 origin-top-right rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerDownload(
                          `/api/conversations/${encodeURIComponent(conversation.id)}/export?format=md`
                        );
                        setExportOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      Export Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerDownload(
                          `/api/conversations/${encodeURIComponent(conversation.id)}/export?format=json`
                        );
                        setExportOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
                    >
                      <FileJson className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      Export JSON
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={onRequestDeleteChat}
              aria-label="Delete conversation"
              title="Delete conversation"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Light mode' : 'Dark mode'}
          className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isDark ? 'sun' : 'moon'}
              initial={{ opacity: 0, rotate: -30, scale: 0.8 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 30, scale: 0.8 }}
              transition={{ duration: 0.16 }}
              className="flex items-center justify-center"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
    </header>
  );
}
