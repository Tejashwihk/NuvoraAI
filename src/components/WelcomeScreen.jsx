import React from 'react';
import { motion } from 'motion/react';
import {
  Code2,
  BookOpen,
  Lightbulb,
  Calendar,
  ArrowUpRight,
  AlertTriangle,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo.jsx';
import { TextEffect } from './motion/TextEffect.jsx';

const STARTER_PROMPTS = [
  {
    icon: Code2,
    category: 'Engineering',
    title: 'Explain & code',
    subtitle: 'Understand async/await in JavaScript with practical examples and pitfalls',
    prompt:
      'Explain how async/await works in JavaScript with a practical example and common mistakes to avoid.',
  },
  {
    icon: BookOpen,
    category: 'Learning',
    title: 'Learn a concept',
    subtitle: 'Break down neural networks from first principles with an analogy',
    prompt:
      'Break down the core concepts of neural networks like I am learning them for the first time, with an intuitive analogy.',
  },
  {
    icon: Lightbulb,
    category: 'Ideation',
    title: 'Brainstorm ideas',
    subtitle: 'Explore 5 full-stack portfolio projects that solve everyday problems',
    prompt:
      'Suggest 5 creative full-stack portfolio project ideas that solve real everyday problems and include recommended tech stacks.',
  },
  {
    icon: Calendar,
    category: 'Planning',
    title: 'Plan a goal',
    subtitle: 'Build a focused 4-week technical interview preparation roadmap',
    prompt:
      'Help me create a focused 4-week study plan to prepare for technical software engineering interviews.',
  },
];

export function WelcomeScreen({ userName, aiConfigured, onPromptClick, onOpenSettings }) {
  const firstName = userName?.trim().split(/\s+/)[0] || 'there';

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="relative mx-auto flex w-full max-w-[780px] flex-1 flex-col items-center justify-center px-5 py-10 sm:px-8 sm:py-12">
      {/* Subtle centered ambient wash behind the hero orb */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[380px] w-[520px] -translate-x-1/2 -translate-y-[62%] rounded-full opacity-55 blur-3xl dark:opacity-35"
        style={{
          background:
            'radial-gradient(circle at 42% 45%, rgba(109, 93, 252, 0.14), rgba(37, 99, 235, 0.08) 52%, transparent 74%)',
        }}
      />

      {/* Hero centerpiece */}
      <div className="relative z-10 flex flex-col items-center text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.88, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="mb-7"
        >
          <BrandLogo size={76} glow />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="mb-3.5 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-3 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] shadow-[0_2px_10px_rgba(15,23,42,0.03)] backdrop-blur-sm"
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: 'var(--accent-gradient)' }}
          />
          <span>NuvoraAi Workspace</span>
        </motion.div>

        <h1 className="max-w-[640px] text-[32px] font-semibold leading-[1.15] tracking-[-0.038em] text-[var(--text-primary)] sm:text-[42px]">
          <TextEffect>{`${greeting},`}</TextEffect>{' '}
          <span className="text-gradient-accent">
            <TextEffect delay={0.1}>{`${firstName}.`}</TextEffect>
          </span>
        </h1>

        <motion.p
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="mt-3 max-w-[490px] text-[15px] leading-[1.65] text-[var(--text-secondary)]"
        >
          How can I help you think, write, or build today? Ask a question, drop in a document, or start with a prompt below.
        </motion.p>
      </div>

      {!aiConfigured && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.2 }}
          className="relative z-10 mt-6 flex w-full max-w-[640px] items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50/85 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <div className="font-medium">Gemini API key not configured</div>
            <p className="leading-relaxed opacity-90">
              Add{' '}
              <code className="rounded bg-amber-200/50 px-1 py-0.5 font-mono text-[11.5px] dark:bg-amber-900/50">
                GEMINI_API_KEY
              </code>{' '}
              to your backend{' '}
              <code className="rounded bg-amber-200/50 px-1 py-0.5 font-mono text-[11.5px] dark:bg-amber-900/50">
                .env
              </code>{' '}
              file and restart the server to enable live AI responses.
            </p>
            <button
              type="button"
              onClick={() => onOpenSettings('preferences')}
              className="font-medium underline underline-offset-2 hover:opacity-80"
            >
              Open settings
            </button>
          </div>
        </motion.div>
      )}

      {/* Refined suggested prompt cards */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 mt-9 grid w-full max-w-[700px] grid-cols-1 gap-3 sm:grid-cols-2"
      >
        {STARTER_PROMPTS.map(({ icon: Icon, category, title, subtitle, prompt }, idx) => (
          <motion.button
            key={title}
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.34,
              delay: 0.24 + idx * 0.05,
              ease: [0.22, 1, 0.36, 1],
            }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => onPromptClick(prompt)}
            className="myai-surface-lift group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 p-4 text-left backdrop-blur-sm hover:border-[var(--accent-border)]"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/70 text-[var(--text-secondary)] transition-all duration-200 group-hover:border-[var(--accent-border)] group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent)]">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent)]">
                  {category}
                </span>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent)] group-hover:opacity-100" />
            </div>

            <div className="mt-3">
              <div className="text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                {title}
              </div>
              <div className="mt-1 text-[12.5px] leading-[1.5] text-[var(--text-muted)]">
                {subtitle}
              </div>
            </div>
          </motion.button>
        ))}
      </motion.div>
    </div>
  );
}
