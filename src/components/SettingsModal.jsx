import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  User,
  SlidersHorizontal,
  Palette,
  Brain,
  Volume2,
  Shield,
  Sun,
  Moon,
  Monitor,
  Plus,
  Trash2,
  Pencil,
  Check,
  Download,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Play,
  Square,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../lib/api.js';
import { getInitials, triggerDownload } from '../lib/format.js';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../lib/speech.js';
import { TransitionPanel } from './motion/TransitionPanel.jsx';
import { SegmentedControl } from './motion/SegmentedControl.jsx';
import { cn } from '../lib/utils.js';

const TABS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'voice', label: 'Voice', icon: Volume2 },
  { id: 'data', label: 'Data & privacy', icon: Shield },
];

const MEMORY_CATEGORIES = ['general', 'preference', 'profile', 'goal', 'work', 'study'];

const TONE_OPTIONS = [
  { id: 'friendly', label: 'Friendly', desc: 'Warm and conversational' },
  { id: 'professional', label: 'Professional', desc: 'Clear and objective' },
  { id: 'concise', label: 'Concise', desc: 'Brief and direct' },
  { id: 'tutor', label: 'Tutor', desc: 'Step-by-step teaching' },
  { id: 'creative', label: 'Creative', desc: 'Expressive brainstorming' },
];

const LENGTH_OPTIONS = [
  { value: 'brief', label: 'Brief' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'detailed', label: 'Detailed' },
];

const FONT_SIZE_OPTIONS = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Default' },
  { value: 'large', label: 'Large' },
];

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent px-[3px] transition-all duration-150',
        checked ? 'justify-end' : 'justify-start bg-[var(--border-strong)]'
      )}
      style={checked ? { background: 'var(--accent-gradient)' } : undefined}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        className="inline-block h-3.5 w-3.5 rounded-full bg-[var(--bg-surface)] shadow-xs"
      />
    </button>
  );
}

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[13.5px] text-[var(--text-primary)] transition-colors placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]';

const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45';

const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45';

export function SettingsModal({
  open,
  initialTab = 'profile',
  onClose,
  memories,
  onMemoriesChange,
  onClearAllChats,
  onLogout,
}) {
  const { user, settings, aiStatus, updateProfile, updateSettings } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();

  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        stopSpeaking();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const [nameInput, setNameInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [prefs, setPrefs] = useState({
    assistantTone: 'friendly',
    responseLength: 'balanced',
    customInstructions: '',
    model: 'gemini-3.5-flash-lite',
    autoMemory: true,
    fontSize: 'medium',
    voiceName: '',
    voiceRate: 1.0,
    voicePitch: 1.0,
    autoSpeak: false,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [newMemContent, setNewMemContent] = useState('');
  const [newMemCategory, setNewMemCategory] = useState('preference');
  const [memSearch, setMemSearch] = useState('');
  const [editingMemId, setEditingMemId] = useState(null);
  const [editingMemText, setEditingMemText] = useState('');
  const [addingMem, setAddingMem] = useState(false);

  const [voices, setVoices] = useState([]);
  const [testingVoice, setTestingVoice] = useState(false);

  const [deletePass, setDeletePass] = useState('');
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNameInput(user?.name || '');
    if (settings) {
      setPrefs({
        assistantTone: settings.assistantTone,
        responseLength: settings.responseLength,
        customInstructions: settings.customInstructions || '',
        model: settings.model,
        autoMemory: settings.autoMemory,
        fontSize: settings.fontSize,
        voiceName: settings.voiceName || '',
        voiceRate: settings.voiceRate,
        voicePitch: settings.voicePitch,
        autoSpeak: settings.autoSpeak,
      });
    }
  }, [open, user, settings]);

  useEffect(() => {
    if (!open || !isSpeechSynthesisSupported()) return;
    const loadVoices = () => {
      setVoices(window.speechSynthesis.getVoices() || []);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [open]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile(nameInput.trim());
      toast('Profile updated.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      toast('Password updated successfully.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const persistPrefs = async (patch, message = 'Preferences saved.') => {
    setSavingPrefs(true);
    try {
      await updateSettings(patch);
      if (message) toast(message, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleThemeSelect = async (nextTheme) => {
    setTheme(nextTheme);
    try {
      await updateSettings({ theme: nextTheme });
    } catch {
      // local theme still applied
    }
  };

  const handleAddMemory = async (e) => {
    e.preventDefault();
    const content = newMemContent.trim();
    if (!content) return;
    setAddingMem(true);
    try {
      const data = await api.createMemory({ content, category: newMemCategory });
      onMemoriesChange([data.memory, ...memories]);
      setNewMemContent('');
      toast('Memory saved.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAddingMem(false);
    }
  };

  const handleUpdateMemory = async (id) => {
    const content = editingMemText.trim();
    if (!content) return;
    try {
      const data = await api.updateMemory(id, { content });
      onMemoriesChange(memories.map((m) => (m.id === id ? data.memory : m)));
      setEditingMemId(null);
      toast('Memory updated.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDeleteMemory = async (id) => {
    try {
      await api.deleteMemory(id);
      onMemoriesChange(memories.filter((m) => m.id !== id));
      toast('Memory deleted.', 'info');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleClearMemories = async () => {
    try {
      await api.clearAllMemories();
      onMemoriesChange([]);
      toast('All memories cleared.', 'info');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleTestVoice = () => {
    if (testingVoice) {
      stopSpeaking();
      setTestingVoice(false);
      return;
    }
    if (!isSpeechSynthesisSupported()) {
      toast('Text-to-speech is not supported in this browser.', 'error');
      return;
    }
    setTestingVoice(true);
    speakText(
      `Hello ${user?.name?.split(' ')[0] || 'friend'}, I am NuvoraAi, your personal AI companion.`,
      {
        voiceName: prefs.voiceName,
        rate: prefs.voiceRate,
        pitch: prefs.voicePitch,
        onEnd: () => setTestingVoice(false),
        onError: () => setTestingVoice(false),
      }
    );
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    setDeletingAccount(true);
    try {
      await api.deleteAccount(deletePass);
      toast('Account deleted.', 'info');
      onClose();
      onLogout();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  const filteredMemories = memSearch.trim()
    ? memories.filter(
        (m) =>
          m.content.toLowerCase().includes(memSearch.toLowerCase()) ||
          m.category.toLowerCase().includes(memSearch.toLowerCase())
      )
    : memories;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-3 backdrop-blur-[2px] sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          onClick={() => {
            stopSpeaking();
            onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.24 }}
            className="myai-glass flex max-h-[88vh] w-full max-w-[820px] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_24px_64px_rgba(15,23,42,0.14)] md:h-[600px] md:flex-row dark:shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left settings rail */}
            <nav className="flex shrink-0 flex-row gap-0.5 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5 md:w-[210px] md:flex-col md:overflow-x-visible md:border-b-0 md:border-r md:p-3">
              <div className="mb-2 hidden px-2.5 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)] md:block">
                Settings
              </div>

              {TABS.map(({ id, label, icon: Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={cn(
                      'relative flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-[12.5px] font-medium transition-colors md:w-full',
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/70 hover:text-[var(--text-primary)]'
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="settings-tab-pill"
                        transition={{ type: 'spring', bounce: 0.14, duration: 0.26 }}
                        className="absolute inset-0 -z-0 rounded-md bg-[var(--bg-hover)]"
                      />
                    )}
                    <Icon
                      className={cn(
                        'relative z-10 h-3.5 w-3.5 shrink-0',
                        active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                      )}
                    />
                    <span className="relative z-10 whitespace-nowrap">{label}</span>
                    {id === 'memory' && (
                      <span className="relative z-10 ml-auto hidden font-mono text-[11px] tabular-nums text-[var(--text-muted)] md:inline">
                        {memories.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Right panel */}
            <div className="flex min-h-0 flex-1 flex-col bg-[var(--bg-surface)]">
              <div className="flex h-13 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6">
                <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  {TABS.find((t) => t.id === tab)?.label}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    onClose();
                  }}
                  aria-label="Close settings"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5">
                <TransitionPanel activeKey={tab}>
                  {/* PROFILE */}
                  {tab === 'profile' && (
                    <div className="space-y-6">
                      <div className="flex items-center gap-3.5 pb-5 border-b border-[var(--border-subtle)]">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[14px] font-semibold text-[var(--accent)]">
                          {getInitials(user?.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-[14.5px] font-semibold text-[var(--text-primary)]">
                            {user?.name}
                          </div>
                          <div className="truncate text-[12.5px] text-[var(--text-muted)]">
                            {user?.email}
                          </div>
                        </div>
                      </div>

                      <form onSubmit={handleSaveProfile} className="space-y-2.5">
                        <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                          Display name
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={80}
                            value={nameInput}
                            onChange={(e) => setNameInput(e.target.value)}
                            className={cn(INPUT_CLASS, 'flex-1')}
                          />
                          <button
                            type="submit"
                            disabled={savingProfile || nameInput.trim() === user?.name}
                            className={BTN_PRIMARY}
                          >
                            {savingProfile ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      </form>

                      <div className="border-t border-[var(--border-subtle)] pt-5">
                        <form onSubmit={handleChangePassword} className="space-y-3">
                          <div className="text-[13px] font-medium text-[var(--text-primary)]">
                            Change password
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <input
                              type="password"
                              required
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              placeholder="Current password"
                              className={INPUT_CLASS}
                            />
                            <input
                              type="password"
                              required
                              minLength={8}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="New password (8+ chars)"
                              className={INPUT_CLASS}
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={savingPassword}
                            className={BTN_SECONDARY}
                          >
                            {savingPassword ? 'Updating…' : 'Update password'}
                          </button>
                        </form>
                      </div>
                    </div>
                  )}

                  {/* PREFERENCES */}
                  {tab === 'preferences' && (
                    <div className="space-y-5">
                      <div
                        className={cn(
                          'flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-[12.5px]',
                          aiStatus?.configured
                            ? 'border-emerald-200/80 bg-emerald-50/60 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/25 dark:text-emerald-200'
                            : 'border-amber-200/80 bg-amber-50/70 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-200'
                        )}
                      >
                        {aiStatus?.configured ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        )}
                        <div>
                          <div className="font-medium">
                            {aiStatus?.configured
                              ? 'Gemini AI connected'
                              : 'Gemini API key not configured'}
                          </div>
                          <p className="mt-0.5 text-[12px] leading-relaxed opacity-85">
                            {aiStatus?.configured
                              ? 'Responses stream securely from your backend server. API keys are never sent to the browser.'
                              : 'Add GEMINI_API_KEY to your root .env file and restart the backend server.'}
                          </p>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                          Default model
                        </label>
                        <select
                          value={prefs.model}
                          onChange={(e) => setPrefs((p) => ({ ...p, model: e.target.value }))}
                          className={INPUT_CLASS}
                        >
                          {(aiStatus?.models || []).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label} — {m.description}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                          Tone
                        </label>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                          {TONE_OPTIONS.map((opt) => {
                            const active = prefs.assistantTone === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setPrefs((p) => ({ ...p, assistantTone: opt.id }))}
                                className={cn(
                                  'rounded-lg border px-3 py-2 text-left transition-colors',
                                  active
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--border-strong)]'
                                )}
                              >
                                <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                                  {opt.label}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">{opt.desc}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                          Response length
                        </label>
                        <SegmentedControl
                          items={LENGTH_OPTIONS}
                          value={prefs.responseLength}
                          onChange={(val) => setPrefs((p) => ({ ...p, responseLength: val }))}
                          layoutId="pref-length-pill"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                          Custom instructions
                        </label>
                        <textarea
                          rows={3}
                          maxLength={1500}
                          value={prefs.customInstructions}
                          onChange={(e) =>
                            setPrefs((p) => ({ ...p, customInstructions: e.target.value }))
                          }
                          placeholder="e.g. Prefer concise Python examples with type hints."
                          className={cn(INPUT_CLASS, 'resize-none')}
                        />
                        <div className="mt-1 text-right font-mono text-[10.5px] tabular-nums text-[var(--text-muted)]">
                          {prefs.customInstructions.length}/1500
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
                        <div>
                          <div className="text-[13px] font-medium text-[var(--text-primary)]">
                            Automatic memory
                          </div>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            Save non-sensitive preferences you share across conversations.
                          </p>
                        </div>
                        <Toggle
                          checked={prefs.autoMemory}
                          onChange={(val) => setPrefs((p) => ({ ...p, autoMemory: val }))}
                          label="Toggle automatic memory"
                        />
                      </div>

                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={savingPrefs}
                          onClick={() =>
                            persistPrefs({
                              model: prefs.model,
                              assistantTone: prefs.assistantTone,
                              responseLength: prefs.responseLength,
                              customInstructions: prefs.customInstructions,
                              autoMemory: prefs.autoMemory,
                            })
                          }
                          className={BTN_PRIMARY}
                        >
                          {savingPrefs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Save preferences
                        </button>
                      </div>
                    </div>
                  )}

                  {/* APPEARANCE */}
                  {tab === 'appearance' && (
                    <div className="space-y-6">
                      <div>
                        <label className="mb-2.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                          Theme
                        </label>
                        <div className="grid grid-cols-3 gap-3">
                          {[
                            {
                              id: 'light',
                              label: 'Light',
                              icon: Sun,
                              bar: 'bg-[#F8F9FC] border-[#E7EAF1]',
                              canvas: 'bg-[#FFFFFF]',
                              line: 'bg-[#D3D9E6]',
                            },
                            {
                              id: 'dark',
                              label: 'Dark',
                              icon: Moon,
                              bar: 'bg-[#0D1019] border-[#22293E]',
                              canvas: 'bg-[#090B12]',
                              line: 'bg-[#323C59]',
                            },
                            {
                              id: 'system',
                              label: 'System',
                              icon: Monitor,
                              bar: 'bg-gradient-to-r from-[#F8F9FC] to-[#0D1019] border-[#D3D9E6]',
                              canvas: 'bg-gradient-to-r from-[#FFFFFF] to-[#090B12]',
                              line: 'bg-[#7A8296]',
                            },
                          ].map(({ id, label, icon: Icon, bar, canvas, line }) => {
                            const active = theme === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => handleThemeSelect(id)}
                                className={cn(
                                  'flex flex-col items-start gap-2 rounded-xl border p-2.5 text-left transition-colors',
                                  active
                                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]'
                                    : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                                )}
                              >
                                <div
                                  className={cn(
                                    'flex h-16 w-full overflow-hidden rounded-lg border border-[var(--border-subtle)]',
                                    canvas
                                  )}
                                >
                                  <div className={cn('h-full w-1/3 border-r', bar)} />
                                  <div className="flex flex-1 flex-col justify-center gap-1.5 px-2">
                                    <div className={cn('h-1.5 w-3/4 rounded-full', line)} />
                                    <div className={cn('h-1.5 w-1/2 rounded-full opacity-60', line)} />
                                  </div>
                                </div>
                                <span className="flex w-full items-center justify-between px-0.5 text-[12.5px] font-medium text-[var(--text-primary)]">
                                  <span className="flex items-center gap-1.5">
                                    <Icon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                                    {label}
                                  </span>
                                  {active && <Check className="h-3.5 w-3.5 text-[var(--accent)]" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="border-t border-[var(--border-subtle)] pt-5">
                        <label className="mb-2 block text-[12px] font-medium text-[var(--text-secondary)]">
                          Reading text size
                        </label>
                        <SegmentedControl
                          items={FONT_SIZE_OPTIONS}
                          value={prefs.fontSize}
                          onChange={(size) => {
                            setPrefs((p) => ({ ...p, fontSize: size }));
                            persistPrefs({ fontSize: size }, `Text size set to ${size}.`);
                          }}
                          layoutId="appearance-font-pill"
                        />
                      </div>
                    </div>
                  )}

                  {/* MEMORY */}
                  {tab === 'memory' && (
                    <div className="space-y-4">
                      <p className="text-[12.5px] leading-relaxed text-[var(--text-muted)]">
                        Saved memories give NuvoraAi helpful context across conversations. Credentials, API keys, and sensitive IDs are blocked automatically.
                      </p>

                      <form onSubmit={handleAddMemory} className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          maxLength={500}
                          value={newMemContent}
                          onChange={(e) => setNewMemContent(e.target.value)}
                          placeholder="Add a memory (e.g. Studying computer science)"
                          className={cn(INPUT_CLASS, 'flex-1')}
                        />
                        <select
                          value={newMemCategory}
                          onChange={(e) => setNewMemCategory(e.target.value)}
                          className={cn(INPUT_CLASS, 'w-full capitalize sm:w-32')}
                        >
                          {MEMORY_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          disabled={addingMem || newMemContent.trim().length < 3}
                          className={cn(BTN_PRIMARY, 'shrink-0')}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </form>

                      {memories.length > 0 && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <input
                            type="text"
                            value={memSearch}
                            onChange={(e) => setMemSearch(e.target.value)}
                            placeholder="Filter memories…"
                            className={cn(INPUT_CLASS, 'max-w-xs py-1.5 text-[12.5px]')}
                          />
                          <button
                            type="button"
                            onClick={handleClearMemories}
                            className="shrink-0 rounded-md px-2.5 py-1.5 text-[12px] font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                          >
                            Clear all
                          </button>
                        </div>
                      )}

                      {filteredMemories.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--border-strong)] py-12 text-center">
                          <Brain className="mx-auto mb-2 h-5 w-5 text-[var(--text-muted)] opacity-60" />
                          <p className="text-[12.5px] text-[var(--text-muted)]">
                            {memSearch ? 'No memories match your filter.' : 'No saved memories yet.'}
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                          {filteredMemories.map((mem) => (
                            <div key={mem.id} className="flex items-start gap-3 px-3.5 py-3">
                              <div className="min-w-0 flex-1">
                                {editingMemId === mem.id ? (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={editingMemText}
                                      onChange={(e) => setEditingMemText(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleUpdateMemory(mem.id);
                                        if (e.key === 'Escape') setEditingMemId(null);
                                      }}
                                      className={cn(INPUT_CLASS, 'py-1 text-[12.5px]')}
                                      autoFocus
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateMemory(mem.id)}
                                      className="rounded p-1 text-emerald-600 hover:bg-emerald-500/10"
                                      aria-label="Save memory"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMemId(null)}
                                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)]"
                                      aria-label="Cancel"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
                                    {mem.content}
                                  </p>
                                )}
                                <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                  <span className="capitalize font-medium">{mem.category}</span>
                                  <span>·</span>
                                  <span>{mem.source === 'auto' ? 'Auto-saved' : 'Manual'}</span>
                                </div>
                              </div>

                              {editingMemId !== mem.id && (
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMemId(mem.id);
                                      setEditingMemText(mem.content);
                                    }}
                                    aria-label="Edit memory"
                                    className="rounded p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMemory(mem.id)}
                                    aria-label="Delete memory"
                                    className="rounded p-1.5 text-[var(--text-muted)] transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* VOICE */}
                  {tab === 'voice' && (
                    <div className="space-y-5">
                      {!isSpeechSynthesisSupported() && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12.5px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200">
                          Your browser does not support Web Speech text-to-speech.
                        </div>
                      )}

                      <div>
                        <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                          Read-aloud voice
                        </label>
                        <select
                          value={prefs.voiceName}
                          onChange={(e) => setPrefs((p) => ({ ...p, voiceName: e.target.value }))}
                          className={INPUT_CLASS}
                        >
                          <option value="">System default voice</option>
                          {voices.map((v) => (
                            <option key={`${v.name}-${v.lang}`} value={v.name}>
                              {v.name} ({v.lang})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div>
                          <div className="mb-2 flex items-center justify-between text-[12px]">
                            <span className="font-medium text-[var(--text-secondary)]">
                              Speed
                            </span>
                            <span className="font-mono tabular-nums text-[var(--text-primary)]">
                              {prefs.voiceRate.toFixed(1)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.6"
                            max="1.8"
                            step="0.1"
                            value={prefs.voiceRate}
                            onChange={(e) =>
                              setPrefs((p) => ({ ...p, voiceRate: Number(e.target.value) }))
                            }
                            className="myai-range w-full"
                          />
                        </div>
                        <div>
                          <div className="mb-2 flex items-center justify-between text-[12px]">
                            <span className="font-medium text-[var(--text-secondary)]">
                              Pitch
                            </span>
                            <span className="font-mono tabular-nums text-[var(--text-primary)]">
                              {prefs.voicePitch.toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.7"
                            max="1.4"
                            step="0.1"
                            value={prefs.voicePitch}
                            onChange={(e) =>
                              setPrefs((p) => ({ ...p, voicePitch: Number(e.target.value) }))
                            }
                            className="myai-range w-full"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
                        <div>
                          <div className="text-[13px] font-medium text-[var(--text-primary)]">
                            Auto-speak responses
                          </div>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            Read new replies aloud once generation completes.
                          </p>
                        </div>
                        <Toggle
                          checked={prefs.autoSpeak}
                          onChange={(val) => setPrefs((p) => ({ ...p, autoSpeak: val }))}
                          label="Toggle auto-speak"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={savingPrefs}
                          onClick={() =>
                            persistPrefs(
                              {
                                voiceName: prefs.voiceName,
                                voiceRate: prefs.voiceRate,
                                voicePitch: prefs.voicePitch,
                                autoSpeak: prefs.autoSpeak,
                              },
                              'Voice settings saved.'
                            )
                          }
                          className={BTN_PRIMARY}
                        >
                          Save voice settings
                        </button>
                        <button
                          type="button"
                          onClick={handleTestVoice}
                          className={BTN_SECONDARY}
                        >
                          {testingVoice ? (
                            <>
                              <Square className="h-3 w-3 fill-current text-red-500" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3" />
                              Preview
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* DATA & PRIVACY */}
                  {tab === 'data' && (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      <div className="flex items-center justify-between gap-4 pb-4">
                        <div>
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            Export all conversations
                          </div>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            Download a JSON archive of your chat history.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerDownload('/api/conversations/export-all')}
                          className={cn(BTN_SECONDARY, 'shrink-0')}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Export
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 py-4">
                        <div>
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            Clear chat history
                          </div>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            Permanently delete every conversation and attachment.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onClearAllChats}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-transparent px-3.5 py-2 text-[12.5px] font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:border-red-900/60 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear all
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 py-4">
                        <div>
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                            Sign out
                          </div>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            End your session on this browser.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onLogout();
                          }}
                          className={cn(BTN_SECONDARY, 'shrink-0')}
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Logout
                        </button>
                      </div>

                      <div className="pt-4">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <div className="text-[13.5px] font-medium text-red-600 dark:text-red-400">
                              Delete account
                            </div>
                            <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                              Permanently remove your account, chats, memories, and files.
                            </p>
                          </div>
                          {!showDeleteAccount && (
                            <button
                              type="button"
                              onClick={() => setShowDeleteAccount(true)}
                              className="shrink-0 rounded-lg bg-red-600 px-3.5 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-red-700"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                        {showDeleteAccount && (
                          <form onSubmit={handleDeleteAccount} className="mt-3 flex flex-wrap gap-2">
                            <input
                              type="password"
                              required
                              value={deletePass}
                              onChange={(e) => setDeletePass(e.target.value)}
                              placeholder="Confirm password"
                              className={cn(INPUT_CLASS, 'min-w-[200px] flex-1')}
                            />
                            <button
                              type="submit"
                              disabled={deletingAccount}
                              className="rounded-lg bg-red-600 px-3.5 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-55"
                            >
                              {deletingAccount ? 'Deleting…' : 'Confirm delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowDeleteAccount(false);
                                setDeletePass('');
                              }}
                              className={BTN_SECONDARY}
                            >
                              Cancel
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  )}
                </TransitionPanel>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
