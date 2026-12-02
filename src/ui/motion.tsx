'use client';
// Exits. React drops a closed overlay at once, so a copy of it stays behind and plays its own
// entrance (the enter-* classes in globals.css) backwards, then goes.
import { useCallback } from 'react';

const OUT_MS = 160;
/** The overlay entrances. A view swap that remounts the same overlay skips them (the inside still animates). */
const SHELL = new Set(['enter-fade', 'enter-pop', 'enter-rise', 'enter-side', 'enter-drop']);

let leaving: { key: string; node: Element; cancel: () => void } | null = null;

/**
 * A ref that animates the element out when it unmounts. Unmounting and mounting again under the same
 * `key` in one commit (a view swap) is not an exit: the old copy isn't kept and the new one doesn't re-enter.
 */
export function useExit<T extends HTMLElement>(key: string, ref?: React.RefObject<T | null>) {
  return useCallback(
    (node: T | null) => {
      if (!node) return;
      if (ref) ref.current = node;
      if (leaving?.key === key) {
        const again = leaving.node === node; // React's dev double-mount, not a swap
        leaving.cancel();
        if (!again) for (const a of node.getAnimations({ subtree: true })) if (SHELL.has((a as CSSAnimation).animationName)) a.finish();
      }
      return () => {
        if (ref) ref.current = null;
        leave(node, key);
      };
    },
    [key, ref],
  );
}

function leave(node: HTMLElement, key: string) {
  const parent = node.parentNode;
  // Not shown (say the desktop popover on a phone), or motion is off: nothing to play.
  if (!parent || !node.getClientRects().length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const next = node.nextSibling;
  const ghost = node.cloneNode(true) as HTMLElement;
  // A copy starts scrolled to the top; keep where the person had scrolled to.
  const all = [node, ...node.querySelectorAll('*')];
  const scrolled = all.flatMap((el, i) => (el.scrollTop ? [[i, el.scrollTop] as const] : []));
  let cancelled = false;
  const me = { key, node, cancel: () => (cancelled = true) };
  leaving = me;
  queueMicrotask(() => {
    if (leaving === me) leaving = null;
    // Still on the page (a re-run), or the whole page went with it: nothing to animate.
    if (cancelled || node.isConnected || !parent.isConnected) return;
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    for (const el of [ghost, ...ghost.querySelectorAll('[id]')]) el.removeAttribute('id');
    let root = ghost;
    if (ghost instanceof HTMLDialogElement) {
      // A copy of a modal <dialog> can't be modal again: pin it where it was and fake its backdrop.
      root = document.createElement('div');
      root.style.cssText = `position:fixed;inset:0;z-index:60;background:#11135c66;animation:enter-fade ${OUT_MS}ms ease-in reverse both`;
      ghost.style.cssText = 'position:fixed;inset:0';
      root.append(ghost);
    }
    parent.insertBefore(root, next?.parentNode === parent ? next : null);
    const copies = [ghost, ...ghost.querySelectorAll<HTMLElement>('*')];
    for (const [i, top] of scrolled) copies[i].scrollTop = top;
    for (const el of copies) {
      const name = getComputedStyle(el).animationName;
      if (name === 'none') continue;
      // Only the way it came in goes backwards; a shake or a message popping in inside it would replay.
      if (el !== ghost && !SHELL.has(name)) {
        el.style.animation = 'none';
        continue;
      }
      Object.assign(el.style, { animationDirection: 'reverse', animationDuration: `${OUT_MS}ms`, animationTimingFunction: 'ease-in', animationDelay: '0s', animationFillMode: 'both' });
    }
    setTimeout(() => root.remove(), OUT_MS + 40);
  });
}

/** A div that animates out when it unmounts, for server components. */
export function Exit({ name, ...props }: { name: string } & React.ComponentProps<'div'>) {
  return <div ref={useExit(name)} {...props} />;
}

/** Opens its content's height from zero, so a message slides the things under it down instead of shoving them. */
export function Grow({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`grid grid-rows-[1fr] enter-grow ${className}`}>
      <div className="min-h-0 overflow-clip">{children}</div>
    </div>
  );
}
