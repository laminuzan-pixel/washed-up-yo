'use client';
// The cash count: the drawer's expected cash shows up front, staff enter what they counted, confirm, and see over or short.
import { useEffect, useState } from 'react';
import { grouped, pressKey } from '@/domain/intake';
import { parsePesos, peso } from '@/domain/money';
import { useCommand } from '@/ui/feedback';
import { closeCashAction, expectedCashAction } from './actions';
import { AmountPad, Confirm, Dialog, note, Problems, useSettled, whenSettled } from './counter-ui';
import { primary } from './new/intake-ui';

export function CloseCashDialog({ onClose }: { onClose: () => void }) {
  const [counted, setCounted] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [expected, setExpected] = useState<number | null>(null);
  useEffect(() => {
    expectedCashAction().then(setExpected, () => setExpected(null));
  }, []);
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
            {expected !== null && (
              <p role="status" className="flex flex-wrap items-baseline justify-between gap-x-2.5 rounded-2xl bg-aqua-100 px-4 py-2">
                <span className="text-[16px] font-bold">Should be in the drawer</span>
                <b className="ml-auto font-display text-[28px] leading-[34px] font-bold whitespace-nowrap tabular-nums">{peso(expected)}</b>
              </p>
            )}
            <p className={note}>Count every bill and coin in the drawer and type what you counted.</p>
            <AmountPad name="You counted" value={`₱${grouped(counted || '0')}`} onKey={key} />
            <Problems errors={close.errors} />
          </>
        )}
      </Dialog>
      {confirming && value !== undefined && (
        <Confirm
          title={`Close cash with ${peso(value)} counted?`}
          detail={`${expected === null ? '' : value === expected ? 'The drawer matches. ' : `The drawer should have ${peso(expected)}. `}After confirming, only an owner can fix the count.`}
          go="Confirm count"
          pending={close.pending}
          onConfirm={confirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
