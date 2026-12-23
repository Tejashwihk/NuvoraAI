import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils.js';

/**
 * Motion Primitives–inspired segmented pill switcher using shared layoutId.
 */
export function SegmentedControl({
  items,
  value,
  onChange,
  layoutId,
  className,
  itemClassName,
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'relative inline-flex w-full items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-0.5',
        className
      )}
    >
      {items.map((item) => {
        const isActive = item.value === value;
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.value)}
            className={cn(
              'relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-[6px] px-3 py-1.5 text-[13px] font-medium transition-colors duration-150',
              isActive
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]',
              itemClassName
            )}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', bounce: 0.15, duration: 0.32 }}
                className="absolute inset-0 -z-10 rounded-[6px] border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
              />
            )}
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
