'use client';
// The blind cash count: enter it, confirm, and only then see whether the drawer matches.
import { useState } from 'react';
import { grouped, pressKey } from '@/domain/intake';
import { parsePesos, peso } from '@/domain/money';
import { useCommand } from '@/ui/feedback';
import { closeCashAction } from './actions';
import { AmountPad, Confirm, Dialog, note, Problems, useSettled, whenSettled } from './counter-ui';
import { primary } from './new/intake-ui';

export function CloseCashDialog({ onClose }: { onClose: () => void }) {
  const [counted, setCounted] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{ title: string; detail?: string; matches: boolean } | null>(null);
  const close = useCommand(closeCashAction, { quiet: true });
  const settled = useSettled(result);
  const value = parsePesos(counted);
  const key = (k: string) => setCounted(pressKey(counted, k, 6));

  async function confirm() {
    if (value === undefined) return;
    const r = await close.run({ counted: value });
    setConfirming(false);
    if (r?.kind === 'success' || r?.kind === 'warning') setResult({ title: r.title.replace('Cash closed · ', ''), detail: r.detail, matches: r.kind === 'success' });
  }

  return (
    <>
      <Dialog
        name="Close cash"
        title="Close cash"
        narrowBox
        onClose={onClose}
        onKey={result ? undefined : key}
        inert={confirming}
        foot={
          result ? (
            <button type="button" {...whenSettled(settled, onClose)} className={primary}>
              Done
            </button>
          ) : (
            <button type="button" disabled={value === undefined} {...whenSettled(settled, () => setConfirming(true))} className={primary}>
              Close cash
            </button>
          )
        }
      >
        {result ? (
          <p role="status" className={`grid gap-1.5 rounded-2xl px-[18px] py-[22px] text-center enter-pop ${result.matches ? 'bg-success-100' : 'bg-warning-100'}`}>
            <b className="font-display text-[30px] leading-[34px] font-semibold">{result.title[0].toUpperCase() + result.title.slice(1)}</b>
            <span>{result.detail}</span>
          </p>
        ) : (
          <>
            <p className={note}>Count every bill and coin in the drawer. You’ll see if it matches after you confirm.</p>
            <AmountPad name="You counted" value={`₱${grouped(counted || '0')}`} onKey={key} />
            <Problems errors={close.errors} />
          </>
        )}
      </Dialog>
      {confirming && value !== undefined && (
        <Confirm
          title={`Close cash with ${peso(value)} counted?`}
          detail="You’ll see whether the drawer matches after confirming. After that, only an owner can fix the count."
          go="Confirm count"
          pending={close.pending}
          onConfirm={confirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
