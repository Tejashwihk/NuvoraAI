import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils.js';

/**
 * Animated 3D-inspired glass AI orb for NuvoraAi.
 * Renders cleanly from 20px inline avatars up to 96px hero centerpieces.
 * Pass `thinking` while generating to subtly energize the internal flow.
 */
export function BrandLogo({ size = 28, thinking = false, glow = false, className = '' }) {
  const isHero = size >= 44;

  return (
    <motion.div
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        'nuvora-orb relative flex shrink-0 items-center justify-center rounded-full select-none',
        thinking && 'nuvora-orb-thinking',
        glow && 'nuvora-orb-glow',
        className
      )}
      animate={
        isHero
          ? thinking
            ? { scale: [1, 1.055, 1] }
            : { y: [0, -3.5, 0] }
          : undefined
      }
      transition={
        isHero
          ? {
              duration: thinking ? 1.6 : 5.2,
              repeat: Infinity,
              ease: 'easeInOut',
            }
          : undefined
      }
    >
      {/* Ambient diffused halo */}
      {(glow || isHero || thinking) && (
        <span
          className={cn(
            'pointer-events-none absolute rounded-full blur-xl transition-opacity duration-500',
            isHero ? '-inset-3.5 opacity-60 dark:opacity-55' : '-inset-1.5 opacity-55'
          )}
          style={{
            background:
              'radial-gradient(circle at 32% 32%, rgba(124, 92, 255, 0.55), rgba(37, 99, 235, 0.42) 55%, transparent 78%)',
          }}
        />
      )}

      {/* Clipped 3D sphere shell */}
      <span className="nuvora-orb-sphere relative block h-full w-full overflow-hidden rounded-full">
        {/* Base deep luminous core */}
        <span
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 30% 24%, #ffffff 0%, #c4b5fd 16%, #7c5cff 44%, #2563eb 74%, #101b42 100%)',
          }}
        />

        {/* Swirling chromatic plasma layer 1 */}
        <span className="nuvora-orb-swirl absolute -inset-[35%] rounded-full opacity-90" />

        {/* Swirling electric blue caustic layer 2 */}
        <span className="nuvora-orb-swirl-reverse absolute -inset-[30%] rounded-full opacity-75" />

        {/* Inner translucent glow core */}
        <span
          className="absolute inset-[14%] rounded-full opacity-80 blur-[2px]"
          style={{
            background:
              'radial-gradient(circle at 65% 68%, rgba(56, 189, 248, 0.85), rgba(139, 92, 246, 0.35) 55%, transparent 80%)',
          }}
        />

        {/* Crisp glass specular highlight (top-left) */}
        <span
          className="absolute left-[14%] top-[9%] h-[34%] w-[44%] -rotate-18 rounded-full opacity-85"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(255, 255, 255, 0.96) 0%, rgba(255, 255, 255, 0.32) 55%, transparent 85%)',
          }}
        />

        {/* Bottom Fresnel rim bounce light */}
        <span
          className="absolute inset-0 rounded-full"
          style={{
            boxShadow:
              'inset -2px -3px 8px rgba(56, 189, 248, 0.55), inset 2px 3px 6px rgba(255, 255, 255, 0.55), inset 0 0 0 1px rgba(255, 255, 255, 0.32)',
          }}
        />
      </span>
    </motion.div>
  );
}
