import React, { useEffect, useRef } from 'react';
import type { FloatingDamage } from '../types/game';

export interface FloatingDamageBus {
  push: (dmg: FloatingDamage) => void;
  subscribe: (fn: (dmg: FloatingDamage) => void) => () => void;
}

export function createFloatingDamageBus(): FloatingDamageBus {
  const listeners = new Set<(dmg: FloatingDamage) => void>();
  return {
    push: (dmg) => {
      listeners.forEach((fn) => fn(dmg));
    },
    subscribe: (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

const MAX_NODES = 28;
const LIFETIME_MS = 860;

const POP_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: 'translate(-50%, -34%) scale(0.45) rotate(-4deg)', offset: 0 },
  { opacity: 1, transform: 'translate(-50%, -68%) scale(1.32) rotate(2deg)', offset: 0.16 },
  { opacity: 1, transform: 'translate(-50%, -92%) scale(1.06) rotate(0deg)', offset: 0.42 },
  { opacity: 0, transform: 'translate(-50%, -148%) scale(0.9) rotate(-1deg)', offset: 1 },
];

const POP_TIMING: KeyframeAnimationOptions = {
  duration: LIFETIME_MS,
  easing: 'cubic-bezier(0.16, 0.9, 0.28, 1)',
  fill: 'forwards',
};

interface PooledNode {
  wrap: HTMLDivElement;
  label: HTMLSpanElement;
  anim: Animation | null;
  createdAt: number;
  active: boolean;
}

function bloodClassFor(kind: FloatingDamage['kind']): string {
  switch (kind) {
    case 'crit':
      return 'dmg-blood-crit';
    case 'magic':
      return 'dmg-blood-magic';
    case 'heal':
      return 'dmg-blood-heal';
    case 'playerHit':
      return 'dmg-blood-boss';
    default:
      return 'dmg-blood-normal';
  }
}

interface Props {
  bus: FloatingDamageBus;
  visible: boolean;
}

/**
 * Zero-React-re-render, zero-reflow floating combat damage overlay.
 * Drives a fixed pool of 28 GPU-composited DOM nodes directly via Web Animations
 * so rapid combat hits never reconcile the root App component.
 */
export const FloatingDamageLayer: React.FC<Props> = React.memo(({ bus, visible }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const pool: PooledNode[] = [];
    for (let i = 0; i < MAX_NODES; i++) {
      const wrap = document.createElement('div');
      wrap.style.display = 'none';
      wrap.style.position = 'absolute';
      wrap.style.left = '0px';
      wrap.style.top = '0px';
      wrap.style.pointerEvents = 'none';
      wrap.style.willChange = 'transform';

      const label = document.createElement('span');
      label.className = 'inline-block select-none dmg-blood-normal';
      label.style.fontFamily = "'Oxanium', system-ui, sans-serif";
      label.style.fontWeight = '800';
      label.style.fontVariantNumeric = 'tabular-nums';
      label.style.lineHeight = '1';
      label.style.letterSpacing = '-0.01em';
      label.style.textShadow =
        '-1px -1px 0 #140305, 1px -1px 0 #140305, -1px 1px 0 #140305, 1px 1px 0 #140305, 0 2px 4px rgba(0, 0, 0, 0.9)';
      label.style.willChange = 'transform, opacity';

      wrap.appendChild(label);
      container.appendChild(wrap);
      pool.push({ wrap, label, anim: null, createdAt: 0, active: false });
    }

    let sweepTimer: number | null = null;
    const ensureSweep = () => {
      if (sweepTimer !== null) return;
      sweepTimer = window.setInterval(() => {
        const now = performance.now();
        let anyActive = false;
        for (let i = 0; i < pool.length; i++) {
          const node = pool[i];
          if (!node.active) continue;
          if (now - node.createdAt >= LIFETIME_MS + 60) {
            node.active = false;
            node.wrap.style.display = 'none';
          } else {
            anyActive = true;
          }
        }
        if (!anyActive && sweepTimer !== null) {
          window.clearInterval(sweepTimer);
          sweepTimer = null;
        }
      }, 220);
    };

    const unsub = bus.subscribe((dmg) => {
      const idx = cursorRef.current;
      cursorRef.current = (idx + 1) % MAX_NODES;
      const node = pool[idx];
      node.createdAt = dmg.createdAt || performance.now();
      node.active = true;

      node.label.textContent = String(dmg.amount);
      node.label.className = `inline-block select-none ${bloodClassFor(dmg.kind)}`;
      node.wrap.style.transform = `translate3d(${Math.round(dmg.x)}px, ${Math.round(dmg.y - 34)}px, 0)`;
      node.wrap.style.display = 'block';

      if (node.anim) {
        node.anim.cancel();
      }
      if (typeof node.label.animate === 'function') {
        node.anim = node.label.animate(POP_KEYFRAMES, POP_TIMING);
      }
      ensureSweep();
    });

    return () => {
      unsub();
      if (sweepTimer !== null) {
        window.clearInterval(sweepTimer);
        sweepTimer = null;
      }
      for (let i = 0; i < pool.length; i++) {
        pool[i].anim?.cancel();
        pool[i].wrap.remove();
      }
    };
  }, [bus]);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      style={{ display: visible ? 'block' : 'none' }}
    />
  );
});
FloatingDamageLayer.displayName = 'FloatingDamageLayer';
