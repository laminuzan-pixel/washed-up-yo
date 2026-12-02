'use client';
// Clock in / take over / clock out: tap a name, then enter the 4-digit PIN in a dialog over the names. Values are the People and PIN design's.
import Image from 'next/image';
import { CounterLink as Link, go } from '../tablet-client';

import { useState } from 'react';
import logo from '@/ui/washed-up-logo.webp';
import { useCommand } from '@/ui/feedback';
import { Bone, Loading, rows } from '@/ui/skeleton';
import { clockOutAction, enterPinAction, lockOwnerToolsAction } from '../actions';
import { note, Overlay } from '../counter-ui';
import { barButton, heading, label, ring } from '../new/intake-ui';

type Person = { ref: string; name: string; role: 'staff' | 'owner'; clockedIn: boolean; active: boolean };
type Picked = { person: Person; mode: 'in' | 'out' };

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const key = `${ring} min-h-[76px] touch-manipulation rounded-2xl narrow:min-h-[68px] disabled:cursor-not-allowed disabled:opacity-40`;
const digitKey = `${key} bg-sunken font-display text-[30px] font-semibold active:bg-bubble`;
const wordKey = `${key} border-2 border-line-strong bg-transparent font-bold active:bg-sunken`;

/** What the PIN does: the dialog's label. */
function actionOf({ person, mode }: Picked) {
  if (mode === 'out') return 'Clock out';
  if (person.role === 'owner') return 'Unlock owner tools';
  return person.clockedIn ? 'Take over the tablet' : 'Clock in';
}

export function PeoplePicker({ people }: { people: Person[] }) {

  const [picked, setPicked] = useState<Picked | null>(null);
  const [pin, setPin] = useState('');
  const enter = useCommand(enterPinAction);
  const out = useCommand(clockOutAction);
  const lock = useCommand(lockOwnerToolsAction);
  const cmd = picked?.mode === 'out' ? out : enter;
  const active = people.find((p) => p.active);
  // The last wrong PIN shows until a digit is typed.
  const err = pin ? undefined : cmd.errors.pin;
  const locked = err?.title === 'Too many wrong PINs';

  function close() {
    setPicked(null);
    setPin('');
    // One person's wrong PIN or lockout mustn't carry over to the next name tapped.
    enter.setErrors({});
    out.setErrors({});
  }

  async function press(k: string) {
    if (!picked || cmd.pending) return;
    if (k === 'del') return setPin((p) => p.slice(0, -1));
    if (!/^\d$/.test(k) || locked) return;
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    const r = await cmd.run({ person: picked.person.ref, pin: next });
    setPin('');
    if (r?.kind === 'success') {
      close();
      go(picked.mode === 'in' ? '/counter' : '/counter?v=people');
    }
  }

  return (
    <div className="flex h-[var(--counter-h,100dvh)] flex-col overflow-hidden leading-[normal]">
      {/* data-own-bar hides the counter layout's bar. */}
      <header
        data-own-bar
        inert={!!picked}
        className="no-print relative z-[2] flex min-h-20 flex-none items-center gap-3.5 border-b-2 border-navy bg-white px-4 py-1.5 shadow-[0_3px_0_var(--color-aqua)] narrow:gap-2 narrow:px-3"
      >
        <Image src={logo} alt="Washed Up Yo" preload sizes="84px" className="h-[52px] w-auto max-w-none flex-none max-[479px]:h-11" />
        <span className="font-display text-[24px] font-semibold max-[479px]:hidden">Shop counter</span>
        {active && (
          <div className="ml-auto flex items-center gap-3">
            <span className="text-[15px] font-bold whitespace-nowrap text-ink-muted narrow:hidden">{active.name} is at the counter</span>
            {active.role === 'owner' && (
              <button
                type="button"
                disabled={lock.pending}
                onClick={async () => {
                  await lock.run({});
                }}
                className={`${barButton} border-navy bg-warning-300`}
              >
                Lock owner tools
              </button>
            )}
            <Link href="/counter" className={`${barButton} border-navy bg-white`}>
              Back to the counter
            </Link>
          </div>
        )}
      </header>

      <main inert={!!picked} className="grid min-h-0 flex-1 content-start gap-[22px] overflow-y-auto px-8 py-7 narrow:gap-4 narrow:px-4 narrow:py-[18px]">
        <div className="grid gap-1">
          <h1 className={heading}>Who’s at the counter?</h1>
          <p className={note}>{people.length ? 'Tap your name, then enter your 4-digit PIN.' : 'No staff yet. An owner adds staff under Staff.'}</p>
        </div>
        <ul className="grid grid-cols-3 gap-4 narrow:grid-cols-2 narrow:gap-3">
          {people.map((p) => (
            <li
              key={p.ref}
              className={`flex min-h-[176px] min-w-0 flex-col overflow-hidden rounded-3xl border-2 border-navy shadow-sticker narrow:min-h-[140px] ${p.active ? 'bg-aqua-100' : 'bg-white'}`}
            >
              <button
                type="button"
                onClick={() => setPicked({ person: p, mode: 'in' })}
                className="grid w-full min-w-0 flex-1 content-start justify-items-start gap-2.5 px-5 pt-[22px] pb-[18px] text-left touch-manipulation outline-2 outline-transparent hover:bg-soap-100 focus-visible:shadow-[inset_0_0_0_4px_var(--color-soap)]"
              >
                <b className="font-display text-[34px] leading-[38px] font-semibold [overflow-wrap:anywhere] narrow:text-[26px] narrow:leading-[30px]">{p.name}</b>
                {p.role === 'owner' ? (
                  <span className="inline-flex items-center rounded-full bg-warning-300 px-2.5 py-0.5 text-[12px] leading-[18px] font-bold whitespace-nowrap">Owner</span>
                ) : (
                  <Status person={p} />
                )}
              </button>
              {p.clockedIn && (
                <button
                  type="button"
                  onClick={() => setPicked({ person: p, mode: 'out' })}
                  className="min-h-[60px] flex-none border-t-2 border-navy text-[17px] font-bold text-soap touch-manipulation outline-2 outline-transparent hover:bg-soap-100 focus-visible:shadow-[inset_0_0_0_4px_var(--color-soap)]"
                >
                  Clock out
                </button>
              )}
            </li>
          ))}
        </ul>
      </main>

      {picked && (
        <Overlay name={`${actionOf(picked)}, ${picked.person.name}`} onClose={close} onKey={press} className="z-40 flex items-center justify-center p-4 narrow:p-0">
          <section className="grid max-h-full w-full max-w-[480px] gap-4 overflow-y-auto rounded-3xl border-2 border-navy bg-white enter-pop narrow:enter-rise px-6 pt-[22px] pb-6 narrow:h-full narrow:max-w-none narrow:content-center narrow:rounded-none narrow:border-0 narrow:px-4 narrow:py-5">
            <div className="grid gap-0.5 text-center">
              <p className={label}>{actionOf(picked)}</p>
              <h2 className="font-display text-[36px] leading-[42px] font-semibold [overflow-wrap:anywhere] narrow:text-[30px] narrow:leading-9">{picked.person.name}</h2>
            </div>
            <div role="img" aria-label={`${pin.length} of 4 digits entered`} className={`flex justify-center gap-[18px] py-1 ${err ? 'shake' : ''}`}>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`size-6 rounded-full border-2 ${err ? 'border-danger' : 'border-navy'} ${i < pin.length ? 'bg-navy' : 'bg-white'}`} />
              ))}
            </div>
            <div aria-live="polite" className="grid min-h-16 content-center text-center narrow:min-h-[60px]">
              {err ? (
                <p role="alert" className="grid gap-0.5 rounded-xl enter-pop bg-danger-100 px-3.5 py-2.5 text-left text-[15px] leading-5 font-bold text-danger">
                  <b className="text-[17px] leading-[21px]">{err.title}</b>
                  {err.detail && <span className="font-medium">{err.detail}</span>}
                </p>
              ) : (
                <p className={note}>Five wrong tries lock you out for 5 minutes.</p>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {DIGITS.map((d) => (
                <button key={d} type="button" disabled={locked} onClick={() => press(d)} className={digitKey}>
                  {d}
                </button>
              ))}
              <button type="button" onClick={close} className={`${wordKey} text-[18px]`}>
                Cancel
              </button>
              <button type="button" disabled={locked} onClick={() => press('0')} className={digitKey}>
                0
              </button>
              <button type="button" disabled={locked} onClick={() => press('del')} aria-label="Delete last digit" className={`${wordKey} text-[26px]`}>
                ⌫
              </button>
            </div>
          </section>
        </Overlay>
      )}
    </div>
  );
}

/** A stage-style dot and words: at the counter, on shift, or not clocked in. */
function Status({ person }: { person: Person }) {
  const [text, dot] = person.active ? ['At the counter', 'before:bg-aqua text-ink'] : person.clockedIn ? ['On shift', 'before:bg-bubble text-ink-muted'] : ['Not clocked in', 'before:bg-white text-ink-muted'];
  return (
    <span
      className={`inline-flex items-center gap-[7px] text-[15px] leading-[18px] font-bold whitespace-nowrap before:size-3 before:flex-none before:rounded-full before:border-2 before:border-navy before:content-[''] ${dot}`}
    >
      {text}
    </span>
  );
}

/** The names screen while the tablet opens its copy: the real bar and heading, the name cards greyed. */
export function PeopleSkeleton() {
  return (
    <Loading label="the names" className="flex h-[var(--counter-h,100dvh)] flex-col overflow-hidden leading-[normal]">
      <header className="no-print relative z-[2] flex min-h-20 flex-none items-center gap-3.5 border-b-2 border-navy bg-white px-4 py-1.5 shadow-[0_3px_0_var(--color-aqua)] narrow:gap-2 narrow:px-3">
        <Image src={logo} alt="Washed Up Yo" preload sizes="84px" className="h-[52px] w-auto max-w-none flex-none max-[479px]:h-11" />
        <span className="font-display text-[24px] font-semibold max-[479px]:hidden">Shop counter</span>
      </header>
      <main className="grid min-h-0 flex-1 content-start gap-[22px] overflow-hidden px-8 py-7 narrow:gap-4 narrow:px-4 narrow:py-[18px]">
        <div className="grid gap-1">
          <h1 className={heading}>Who’s at the counter?</h1>
          <p className={note}>Tap your name, then enter your 4-digit PIN.</p>
        </div>
        <div className="grid grid-cols-3 gap-4 narrow:grid-cols-2 narrow:gap-3">
          {rows(3, () => (
            <div className="grid min-h-[176px] content-start justify-items-start gap-2.5 rounded-3xl border-2 border-navy bg-white px-5 pt-[22px] pb-[18px] shadow-sticker narrow:min-h-[140px]">
              <b className="font-display text-[34px] leading-[38px] font-semibold narrow:text-[26px] narrow:leading-[30px]">
                <Bone w={5} />
              </b>
              <span className="text-[15px] leading-[18px]">
                <Bone w={9} />
              </span>
            </div>
          ))}
        </div>
      </main>
    </Loading>
  );
}
