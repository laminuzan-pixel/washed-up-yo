// Counter-sized building blocks of the board, the new order and its saved screen. Values are the design's.
import Image from 'next/image';
import { CounterLink as Link } from '../tablet-client';
import { Grow } from '@/ui/motion';
import logo from '@/ui/washed-up-logo.webp';

// The transparent outline is what forced-colours mode paints in place of the shadow.
export const ring = 'focus-visible:shadow-focus focus-visible:outline-2 focus-visible:outline-transparent';
const press = 'touch-manipulation transition-[translate,box-shadow,background-color] duration-[80ms] motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-45';
export const button = `${ring} ${press} inline-flex items-center justify-center rounded-xl border-2 font-bold`;

export const secondary = `${button} min-h-16 gap-2 border-navy bg-white px-5 text-[18px] leading-[1.2] shadow-sticker-sm hover:bg-soap-100 active:translate-y-0.5 active:shadow-none`;
export const primary = `${button} min-h-[72px] w-full border-navy bg-soap px-3.5 text-[20px] leading-[1.15] text-white shadow-sticker hover:bg-brand-800 active:translate-y-1 active:bg-soap-press active:shadow-none`;
export const danger = `${button} min-h-16 border-navy bg-danger px-5 text-[18px] leading-[1.2] text-white shadow-sticker active:translate-y-0.5 active:shadow-none`;
export const barButton = `${button} min-h-16 gap-2 px-3.5 text-[16px] leading-[1.2] whitespace-nowrap hover:bg-soap-100 max-[479px]:gap-1.5 max-[479px]:px-2 max-[479px]:text-[14px]`;

export const label = 'text-[13px] leading-4 font-bold tracking-[.06em] text-ink-muted uppercase';
export const field = 'grid gap-[5px] text-[15px] font-bold';
export const input = `${ring} min-h-16 w-full min-w-0 rounded-2xl border-2 border-navy bg-white placeholder:text-ink-subtle`;
export const choice = `${ring} min-h-16 min-w-0 rounded-2xl border-2 border-navy px-1.5 py-1 leading-[19px] font-bold touch-manipulation`;
export const choiceOn = 'bg-navy text-white shadow-[inset_0_-5px_0_var(--color-aqua)]';
export const choiceOff = 'bg-white shadow-sticker-sm';
export const heading = 'font-display text-[28px] leading-[34px] font-semibold';

export type AtCounter = { name: string; role: 'staff' | 'owner' };

/** The counter's white bar. With `onSwitch` the form can ask before a half-entered order is thrown away. */
export function IntakeBar({ person, onSwitch, onCancel }: { person: AtCounter; onSwitch?: () => void; onCancel?: () => void }) {
  const switchClass = `${barButton} border-navy bg-white`;
  const switchLabel = `${person.name}, ${person.role}. Switch person`;
  const who = <WhoLabel person={person} />;
  return (
    // data-own-bar hides the counter layout's bar.
    <header data-own-bar className="no-print relative z-[2] flex flex-none flex-wrap items-center gap-x-3.5 gap-y-2 border-b-2 border-navy bg-white px-4 py-1.5 shadow-[0_3px_0_var(--color-aqua)]">
      <Image src={logo} alt="Washed Up Yo" preload sizes="84px" className="h-[52px] w-auto max-[479px]:h-11" />
      <h1 className="font-display text-[24px] font-semibold max-[479px]:hidden">New order</h1>
      <div className="ml-auto flex items-center gap-3">
        {onCancel && (
          <button type="button" onClick={onCancel} className={`${barButton} border-transparent`}>
            Cancel
          </button>
        )}
        {onSwitch ? (
          <button type="button" onClick={onSwitch} aria-label={switchLabel} className={switchClass}>
            {who}
          </button>
        ) : (
          <Link href="/counter?v=people" aria-label={switchLabel} className={switchClass}>
            {who}
          </Link>
        )}
      </div>
    </header>
  );
}

/** The inside of the bar's "who's at the counter" button. */
export function WhoLabel({ person, switchClass = '' }: { person: AtCounter; switchClass?: string }) {
  return (
    <>
      <span>{person.name}</span>
      <span className={`rounded-full px-2.5 py-0.5 text-[12px] leading-[18px] max-[479px]:hidden ${person.role === 'owner' ? 'bg-warning-300' : 'bg-aqua'}`}>
        {person.role === 'owner' ? 'Owner' : 'Staff'}
      </span>
      <span className={`text-soap ${switchClass}`}>Switch</span>
    </>
  );
}

export function Problem({ text, id }: { text?: string; id?: string }) {
  if (!text) return null;
  return (
    <Grow>
      <p id={id} role="alert" className="rounded-xl bg-danger-100 px-3.5 py-2.5 text-[15px] leading-5 font-bold text-danger">
        {text}
      </p>
    </Grow>
  );
}

/**
 * The big number above a keypad; dark while it stands for the scale. With `onSelect` it is one of several the keypad
 * can type into, and dark while it is the one.
 */
export function Readout({ name, value, unit, dark, onSelect }: { name: string; value: string; unit?: string; dark?: boolean; onSelect?: () => void }) {
  const Box = onSelect ? 'button' : 'p';
  return (
    <Box
      {...(onSelect ? { type: 'button' as const, onClick: onSelect, 'aria-pressed': !!dark } : { 'aria-live': 'polite' as const })}
      className={`flex min-h-[76px] w-full flex-wrap items-baseline justify-between gap-x-2.5 rounded-2xl border-2 border-navy px-4 py-2 text-left ${onSelect ? `${ring} touch-manipulation` : ''} ${dark ? 'bg-navy text-white' : 'bg-white'}`}
    >
      <span className={`self-center text-[16px] font-bold ${dark ? 'text-on-navy-muted' : 'text-ink-muted'}`}>{name}</span>
      <span className="ml-auto font-display text-[44px] leading-[52px] font-bold whitespace-nowrap tabular-nums">
        {value}
        {/* Rendered even without a unit: the small's baseline is part of the design's readout height. */}
        <small className={`ml-1.5 text-[22px] font-bold ${dark ? 'text-on-navy-muted' : 'text-ink-muted'}`}>{unit}</small>
      </span>
    </Box>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];

export function Keys({ onKey, className }: { onKey: (key: string) => void; className: string }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onKey(k)}
          aria-label={k === 'del' ? 'Delete last digit' : k === '.' ? 'Decimal point' : undefined}
          className={`${ring} ${className} touch-manipulation rounded-2xl bg-sunken font-display text-[30px] font-semibold active:bg-bubble`}
        >
          {k === 'del' ? '⌫' : k}
        </button>
      ))}
    </div>
  );
}
