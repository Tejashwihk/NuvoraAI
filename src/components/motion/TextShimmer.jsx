import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils.js';

/**
 * Motion Primitives–inspired sliding text shimmer for calm loading indicators.
 */
export function TextShimmer({ children, className, duration = 1.8 }) {
  return (
    <motion.span
      className={cn(
        'inline-block bg-[length:220%_100%] bg-clip-text text-transparent',
        'bg-[linear-gradient(110deg,var(--text-muted)_35%,var(--text-primary)_50%,var(--text-muted)_65%)]',
        className
      )}
      initial={{ backgroundPosition: '100% 50%' }}
      animate={{ backgroundPosition: '-100% 50%' }}
      transition={{
        repeat: Infinity,
        duration,
        ease: 'linear',
      }}
    >
      {children}
    </motion.span>
  );
}
