// Stand-ins while a screen loads. Each loading screen copies its page's real layout and real headings and greys out
// only the data, so nothing jumps when the page arrives.

import { Fragment } from 'react';

/**
 * Grey in place of text that is still loading. Inline, so the line keeps the height the real text gives it.
 * `w` is in ch of the surrounding font (a number) or any CSS width.
 */
export function Bone({ w, className = '' }: { w: number | string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-[0.8em] max-w-full rounded-full bg-line/70 align-[-0.06em] motion-safe:animate-pulse ${className}`}
      style={{ width: typeof w === 'number' ? `${w}ch` : w }}
    />
  );
}

/**
 * A peso amount while it loads. The ₱ stays, invisible and zero-width: the page draws it in the system font, whose taller
 * line metrics set the row's height, so a Bone alone would leave the row a pixel or two short.
 */
export function PesoBone({ w, className }: { w: number | string; className?: string }) {
  return (
    <>
      <span aria-hidden="true" className="invisible inline-block w-0">
        ₱
      </span>
      <Bone w={w} className={className} />
    </>
  );
}

/** Grey in place of a box whose size the page knows: a button, a chip, a field, a tile. Size it with className. */
export function Block({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden="true" style={style} className={`block rounded-xl bg-sunken motion-safe:animate-pulse ${className}`} />;
}

/** Wraps a loading screen: tells screen readers what is on its way. */
export function Loading({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div aria-busy="true" className={className}>
      <p role="status" className="sr-only">
        Loading {label}…
      </p>
      {children}
    </div>
  );
}

/** `n` copies of a row, keyed by index. */
export const rows = (n: number, row: (i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => <Fragment key={i}>{row(i)}</Fragment>);
