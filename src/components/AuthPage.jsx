import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Eye,
  EyeOff,
  ArrowRight,
  Brain,
  FileText,
  Mic,
  Lock,
  Loader2,
  Sun,
  Moon,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo.jsx';
import { SegmentedControl } from './motion/SegmentedControl.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';

const FEATURES = [
  {
    icon: Brain,
    title: 'Persistent memory',
    desc: 'Remembers preferences and context across conversations, with full manual control.',
  },
  {
    icon: FileText,
    title: 'Document & image analysis',
    desc: 'Upload PDFs, DOCX, TXT files, or images and ask grounded follow-up questions.',
  },
  {
    icon: Mic,
    title: 'Voice input & read-aloud',
    desc: 'Speak naturally and listen to responses with configurable speed and voice.',
  },
  {
    icon: Lock,
    title: 'Private by design',
    desc: 'Individual accounts with isolated conversation history and server-side API keys.',
  },
];

const MODE_OPTIONS = [
  { value: 'login', label: 'Sign in' },
  { value: 'signup', label: 'Create account' },
];

export function AuthPage() {
  const { login, signup } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signup(name.trim(), email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (next) => {
    setMode(next);
    setError('');
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[var(--bg-app)]">
      {/* Subtle ambient violet & electric-blue light pools */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-32 top-16 h-[420px] w-[420px] rounded-full opacity-55 blur-3xl dark:opacity-35"
        style={{ background: 'radial-gradient(circle, rgba(109, 93, 252, 0.14), transparent 70%)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-32 bottom-0 h-[460px] w-[460px] rounded-full opacity-55 blur-3xl dark:opacity-35"
        style={{ background: 'radial-gradient(circle, rgba(37, 99, 235, 0.12), transparent 70%)' }}
      />
      {/* Minimal glass top header */}
      <header className="myai-glass relative z-10 flex h-15 w-full items-center justify-between border-b border-[var(--border-subtle)]/80 px-5 sm:px-10">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={26} />
          <span className="text-[14px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            NuvoraAi
          </span>
          <span className="hidden text-[12px] text-[var(--text-muted)] sm:inline">
            Personal AI Companion
          </span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
        >
          {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </header>

      {/* Main split content */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-5 py-10 sm:px-8">
        <div className="relative z-10 grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Left editorial column with 3D AI orb */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="hidden space-y-7 lg:col-span-6 lg:block"
          >
            <BrandLogo size={64} glow />

            <div className="space-y-3.5">
              <p className="inline-flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: 'var(--accent-gradient)' }}
                />
                Thoughtful intelligence
              </p>
              <h1 className="max-w-[520px] text-[42px] font-semibold leading-[1.1] tracking-[-0.04em] text-[var(--text-primary)]">
                A refined workspace for{' '}
                <span className="text-gradient-accent">thinking, coding,</span> and writing.
              </h1>
              <p className="max-w-md text-[15px] leading-[1.65] text-[var(--text-secondary)]">
                Organize ideas, analyze documents, remember what matters, and move effortlessly from question to clarity.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {FEATURES.map(({ icon: Icon, title, desc }) => (
                <div key={title} className="flex items-start gap-3.5 py-3.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      {title}
                    </div>
                    <p className="mt-0.5 text-[12.5px] leading-[1.5] text-[var(--text-muted)]">
                      {desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Right auth panel */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto w-full max-w-[400px] lg:col-span-6 lg:ml-auto lg:mr-0"
          >
            <div className="mb-6 flex flex-col items-center text-center lg:hidden">
              <BrandLogo size={54} glow className="mb-4" />
              <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
                NuvoraAi
              </h1>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                A refined workspace for thinking, coding, and writing.
              </p>
            </div>

            <div className="myai-glass rounded-3xl border border-[var(--border-subtle)] p-6 shadow-[0_20px_60px_rgba(15,23,42,0.07),0_2px_8px_rgba(99,85,245,0.04)] sm:p-8 dark:shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
              <SegmentedControl
                items={MODE_OPTIONS}
                value={mode}
                onChange={switchMode}
                layoutId="auth-mode-pill"
                className="mb-6"
              />

              <div className="mb-5">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  {mode === 'login' ? 'Welcome back' : 'Create your account'}
                </h2>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  {mode === 'login'
                    ? 'Sign in to continue to your conversations and memory.'
                    : 'Set up your private space in seconds.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <AnimatePresence initial={false}>
                  {mode === 'signup' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pb-0.5">
                        <label
                          htmlFor="auth-name"
                          className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                        >
                          Full name
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          required={mode === 'signup'}
                          minLength={2}
                          maxLength={80}
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Alex Rivera"
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[13.5px] text-[var(--text-primary)] transition-colors placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                  >
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-[13.5px] text-[var(--text-primary)] transition-colors placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={mode === 'signup' ? 8 : 1}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter password'}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 pr-9 text-[13.5px] text-[var(--text-primary)] transition-colors placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent-soft)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((s) => !s)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                    >
                      {showPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      {error}
                    </motion.div>
                  )}
                </AnimatePresence>

                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.14 }}
                  type="submit"
                  disabled={submitting}
                  style={{ background: 'var(--accent-gradient)' }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-[13.5px] font-semibold text-white shadow-[0_8px_22px_rgba(99,85,245,0.28)] transition-all hover:shadow-[0_12px_28px_rgba(99,85,245,0.36)] disabled:translate-y-0 disabled:opacity-55"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{mode === 'login' ? 'Signing in…' : 'Creating account…'}</span>
                    </>
                  ) : (
                    <>
                      <span>{mode === 'login' ? 'Continue' : 'Create account'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </motion.button>
              </form>

              <p className="mt-5 text-center text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                Your chats and memories remain private to your account.
              </p>
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
