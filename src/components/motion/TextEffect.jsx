import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils.js';

/**
 * Motion Primitives–inspired refined word-by-word entrance for display headings.
 */
export function TextEffect({ children, className, delay = 0 }) {
  const words = typeof children === 'string' ? children.split(' ') : [children];

  return (
    <span className={cn('inline-block', className)}>
      {words.map((word, index) => (
        <motion.span
          key={`${String(word)}-${index}`}
          initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{
            duration: 0.36,
            delay: delay + index * 0.045,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="inline-block"
        >
          {word}
          {index < words.length - 1 ? '\u00A0' : ''}
        </motion.span>
      ))}
    </span>
  );
}
