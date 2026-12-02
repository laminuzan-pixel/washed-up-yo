'use client';
// The Money pages' Filters button: a panel under it on desktop, a bottom sheet on phones.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useExit } from '@/ui/motion';
import s from './money.module.css';

export type FilterOption = { label: string; href: string; on: boolean };

/**
 * One row: Filters, the filters that are on as tags to remove, then the page's main action. Each choice applies at
 * once, so the "Show" count is always the server's; the panel stays open until Show, Escape or a click outside.
 */
export function Filters({
  title,
  sections,
  tags,
  idle,
  show,
  clearHref,
  children,
}: {
  title: string;
  sections: { title: string; options: FilterOption[] }[];
  /** Filters that are on, each linking to the page without it. */
  tags: { label: string; href: string }[];
  /** What shows when no filter is on: "this month, every kind". */
  idle: string;
  show: string;
  clearHref: string;
  /** The page's main action, at the end of the row. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const pop = useExit<HTMLDivElement>('filters-pop');
  const scrim = useExit<HTMLButtonElement>('filters-scrim');
  const sheet = useExit<HTMLDivElement>('filters-sheet');
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const go = (href: string) => router.replace(href, { scroll: false });
  const close = () => setOpen(false);

  const secs = sections.map((sec) => (
    <div key={sec.title} className={s.sec}>
      <h3>{sec.title}</h3>
      <div className={s.chips}>
        {sec.options.map((o) => (
          <button key={o.label} type="button" className={s.chip} aria-pressed={o.on} onClick={() => go(o.href)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  ));
  const clear = (
    <button type="button" className={`${s.btn} ${s.ghost}`} onClick={() => go(clearHref)}>
      Clear
    </button>
  );
  const done = (
    <button type="button" className={`${s.btn} ${s.primary}`} onClick={close}>
      {show}
    </button>
  );

  return (
    <>
      <div className={s.mf}>
        <div className={s.mfAnchor}>
          <button type="button" className={s.mfFilter} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M7 12h10M10 17h4" />
            </svg>
            Filters
            {tags.length > 0 && <span className={s.tabN}>{tags.length}</span>}
          </button>
          {open && (
            <>
              <button type="button" className={s.mfCatch} aria-label="Close filters" tabIndex={-1} onClick={close} />
              <div ref={pop} className={`${s.mfPop} enter-drop`} role="dialog" aria-label={title}>
                <div className={s.mfPopSecs}>{secs}</div>
                <div className={s.mfPopFoot}>
                  {clear}
                  {done}
                </div>
              </div>
            </>
          )}
        </div>
        <div className={s.mfActive}>
          {tags.length ? (
            tags.map((t) => (
              <Link key={t.label} href={t.href} scroll={false} replace className={s.mfTag} aria-label={`Remove filter: ${t.label}`}>
                {t.label}
                <svg className={s.mfX} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M7 7l10 10M17 7L7 17" />
                </svg>
              </Link>
            ))
          ) : (
            <span className={s.hint}>Showing {idle}</span>
          )}
        </div>
        {children && <span className={s.mfRowEnd}>{children}</span>}
      </div>
      {open && (
        <>
          <button ref={scrim} type="button" className={`${s.scrim} enter-fade`} aria-label="Close filters" onClick={close} />
          <div ref={sheet} className={`${s.sheet} enter-rise`} role="dialog" aria-modal="true" aria-label={title}>
            <span className={s.grab} aria-hidden="true" />
            <h2 className={s.sheetTitle}>{title}</h2>
            {secs}
            <div className={s.sheetFoot}>
              {clear}
              {done}
            </div>
          </div>
        </>
      )}
    </>
  );
}
