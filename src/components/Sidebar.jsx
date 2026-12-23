import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Search,
  MessageSquare,
  Trash2,
  Pencil,
  Check,
  X,
  Settings,
  Brain,
  LogOut,
  PanelLeftClose,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo.jsx';
import { groupConversationsByDate, getInitials } from '../lib/format.js';
import { cn } from '../lib/utils.js';

export function Sidebar({
  open,
  onCloseMobile,
  onToggleCollapse,
  conversations,
  activeConversationId,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onRequestDeleteConversation,
  user,
  memoryCount,
  onOpenSettings,
  onLogout,
  loadingConversations,
}) {
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const editInputRef = useRef(null);

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingId]);

  const startRename = (conv, e) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditTitle(conv.title);
  };

  const commitRename = async (id) => {
    const trimmed = editTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    await onRenameConversation(id, trimmed);
  };

  const groups = groupConversationsByDate(conversations);

  const renderPanel = (isMobile = false) => (
    <aside className="flex h-full w-[264px] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      {/* Top workspace brand */}
      <div className="flex h-14 shrink-0 items-center justify-between px-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobile) onCloseMobile?.();
          }}
          className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]/80"
        >
          <BrandLogo size={26} />
          <span className="text-[14px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            NuvoraAi
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onToggleCollapse?.();
            if (isMobile) onCloseMobile?.();
          }}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* Primary actions */}
      <div className="space-y-2 px-3 pb-3 pt-0.5">
        <motion.button
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.14 }}
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobile) onCloseMobile?.();
          }}
          className="flex h-9 w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors hover:border-[var(--accent-border)] hover:shadow-[0_4px_14px_rgba(99,85,245,0.08)] dark:shadow-none"
        >
          <Plus className="h-4 w-4 text-[var(--accent)]" />
          <span>New chat</span>
        </motion.button>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search chats…"
            aria-label="Search conversations"
            className="h-8.5 w-full rounded-xl border border-transparent bg-[var(--bg-hover)]/65 pl-8 pr-7 text-[12.5px] text-[var(--text-primary)] transition-colors placeholder:text-[var(--text-muted)] hover:bg-[var(--bg-hover)] focus:border-[var(--accent-border)] focus:bg-[var(--bg-surface)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Conversation history */}
      <nav aria-label="Conversations" className="flex-1 overflow-y-auto px-2 pb-3">
        {loadingConversations && conversations.length === 0 ? (
          <div className="space-y-1.5 px-1 pt-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-7 animate-pulse rounded-md bg-[var(--bg-hover)]/80"
              />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <MessageSquare className="mx-auto mb-2.5 h-5 w-5 text-[var(--text-muted)] opacity-60" />
            <p className="text-[12.5px] font-medium text-[var(--text-secondary)]">
              {searchQuery ? 'No matching chats' : 'No conversations yet'}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
              {searchQuery
                ? 'Try searching for another phrase.'
                : 'Start a conversation to build your history.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.label}>
                <div className="mb-1 px-2 text-[11px] font-medium text-[var(--text-muted)]">
                  {group.label}
                </div>
                <div className="space-y-px">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeConversationId;
                    const isEditing = editingId === conv.id;

                    return (
                      <div
                        key={conv.id}
                        onClick={() => {
                          if (!isEditing) {
                            onSelectConversation(conv.id);
                            if (isMobile) onCloseMobile?.();
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            onSelectConversation(conv.id);
                            if (isMobile) onCloseMobile?.();
                          }
                        }}
                        className={cn(
                          'group relative flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[13px] transition-colors',
                          isActive
                            ? 'font-medium text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/75 hover:text-[var(--text-primary)]'
                        )}
                      >
                        {isActive && (
                          <motion.span
                            layoutId={isMobile ? 'sidebar-active-mobile' : 'sidebar-active-desktop'}
                            transition={{ type: 'spring', bounce: 0.12, duration: 0.28 }}
                            className="absolute inset-0 -z-0 rounded-lg bg-[var(--accent-soft)] ring-1 ring-inset ring-[var(--accent-border)]"
                          />
                        )}

                        {isEditing ? (
                          <div
                            className="relative z-10 flex flex-1 items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              ref={editInputRef}
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename(conv.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="h-6 w-full rounded border border-[var(--accent)] bg-[var(--bg-surface)] px-1.5 text-[12.5px] text-[var(--text-primary)]"
                            />
                            <button
                              type="button"
                              onClick={() => commitRename(conv.id)}
                              className="rounded p-0.5 text-emerald-600 hover:bg-emerald-500/10"
                              aria-label="Save title"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)]"
                              aria-label="Cancel rename"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="relative z-10 flex-1 truncate">{conv.title}</span>
                            <div
                              className={cn(
                                'relative z-10 flex items-center gap-0.5 transition-opacity',
                                isActive
                                  ? 'opacity-70 hover:opacity-100'
                                  : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                              )}
                            >
                              <button
                                type="button"
                                onClick={(e) => startRename(conv, e)}
                                aria-label="Rename conversation"
                                title="Rename"
                                className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRequestDeleteConversation(conv);
                                }}
                                aria-label="Delete conversation"
                                title="Delete"
                                className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </nav>

      {/* Bottom utility & profile rail */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] p-2">
        <button
          type="button"
          onClick={() => {
            onOpenSettings('memory');
            if (isMobile) onCloseMobile?.();
          }}
          className="mb-0.5 flex h-8 w-full items-center justify-between rounded-md px-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <span className="flex items-center gap-2">
            <Brain className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            Memory
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
            {memoryCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSettings('profile');
            if (isMobile) onCloseMobile?.();
          }}
          className="mb-1 flex h-8 w-full items-center gap-2 rounded-md px-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Settings</span>
        </button>

        <div className="mt-1 flex items-center gap-2.5 border-t border-[var(--border-subtle)] px-1.5 pb-0.5 pt-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-primary)] shadow-xs">
            {getInitials(user?.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-semibold leading-tight text-[var(--text-primary)]">
              {user?.name}
            </div>
            <div className="truncate text-[11px] leading-tight text-[var(--text-muted)]">
              {user?.email}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Log out"
            title="Log out"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop animated collapsible rail */}
      <motion.div
        initial={false}
        animate={{ width: open ? 264 : 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
        className="hidden h-full shrink-0 overflow-hidden lg:block"
      >
        <div className="h-full w-[264px]">{renderPanel(false)}</div>
      </motion.div>

      {/* Mobile / tablet slide-over drawer */}
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/30 backdrop-blur-[2px]"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
              className="relative z-10 h-full shadow-xl"
            >
              {renderPanel(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
