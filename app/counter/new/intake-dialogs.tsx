'use client';
// The new order's two dialogs. Native <dialog> keeps focus inside, closes on Escape and makes the page behind inert.
import { useEffect, useRef } from 'react';
import { peso } from '@/domain/money';
import { Grow, useExit } from '@/ui/motion';
import { choice, choiceOff, choiceOn, danger, field, heading, input, label, primary, Problem, secondary } from './intake-ui';

export type VoucherCheck = { ok: true; discount: number } | { ok: false; reason: string; detail?: string };

function Sheet({ name, role, onClose, children }: { name: string; role?: 'alertdialog'; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const exit = useExit(name, ref);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    // Focus the dialog, not its first field: on the iPad that would raise the keyboard over it.
    ref.current?.focus();
  }, []);
  return (
    <dialog
      ref={exit}
      tabIndex={-1}
      role={role}
      aria-label={name}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
      className="mx-auto mt-4 max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[600px] gap-3.5 overflow-y-auto rounded-3xl border-2 border-navy bg-white p-[22px] leading-[normal] text-ink outline-none backdrop:bg-navy/40 open:grid enter-pop backdrop:enter-fade"
    >
      <h2 className={heading}>{name}</h2>
      {children}
    </dialog>
  );
}

export function ExtrasDialog({
  code,
  onCode,
  voucher,
  hasLoad,
  voucherError,
  pickupError,
  days,
  pickupOn,
  onPickup,
  note,
  onNote,
  phoneFor,
  phone,
  onPhone,
  onClose,
}: {
  code: string;
  onCode: (code: string) => void;
  /** null while the code is being checked. */
  voucher: VoucherCheck | null;
  hasLoad: boolean;
  voucherError?: string;
  pickupError?: string;
  days: { day: string; name: string }[];
  pickupOn: string;
  onPickup: (day: string) => void;
  note: string;
  onNote: (note: string) => void;
  /** A returning customer with no phone on file: their name, so the phone can be asked for here. */
  phoneFor: string | null;
  phone: string;
  onPhone: (phone: string) => void;
  onClose: () => void;
}) {
  const typed = !!code.trim();
  const past = !!pickupOn && !!days[0] && pickupOn < days[0].day;
  return (
    <Sheet name="Extras" onClose={onClose}>
      <label className={field}>
        Voucher code
        <input
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="Type the code"
          value={code}
          onChange={(e) => onCode(e.target.value.toUpperCase())}
          aria-invalid={!!voucherError || (typed && voucher?.ok === false)}
          aria-describedby="voucher-msg"
          className={`${input} px-4 font-code text-[21px] font-semibold tracking-[.08em] uppercase placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:normal-case`}
        />
      </label>
      <div id="voucher-msg" className="empty:hidden">
        {voucherError ? (
          <Problem text={voucherError} />
        ) : typed && voucher?.ok === false ? (
          <Problem text={`${voucher.reason}. ${voucher.detail ? `${voucher.detail} ` : ''}Clear the code to continue without it.`} />
        ) : typed ? (
          <Grow>
            <p role="status" className="text-[15px] font-bold text-success">
              {!voucher?.ok ? 'Checking the code…' : hasLoad ? `Applies. ${peso(voucher.discount)} off the order.` : 'Applies. The discount shows once the load is on the tag.'}
            </p>
          </Grow>
        ) : null}
      </div>
      <p className={label}>Pickup date</p>
      <div className="grid grid-cols-2 gap-2.5 wide:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.35fr)]">
        {days.map((d) => (
          <button
            key={d.day}
            type="button"
            aria-pressed={pickupOn === d.day}
            onClick={() => onPickup(pickupOn === d.day ? '' : d.day)}
            className={`${choice} text-[17px] ${pickupOn === d.day ? choiceOn : choiceOff}`}
          >
            {d.name}
          </button>
        ))}
        <input type="date" aria-label="Another pickup date" min={days[0]?.day} value={pickupOn} onChange={(e) => onPickup(e.target.value)} className={`${input} px-2 text-[16px]`} />
      </div>
      <Problem text={past ? 'The pickup date has passed. Pick today or a later day.' : pickupError} />
      <label className={field}>
        Note for the shop
        <input value={note} onChange={(e) => onNote(e.target.value)} placeholder="Separate the whites" className={`${input} px-4 text-[21px]`} />
      </label>
      {phoneFor && (
        <label className={field}>
          {phoneFor}’s phone (none on file yet)
          <input type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => onPhone(e.target.value)} className={`${input} px-4 text-[21px]`} />
        </label>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={past || (typed && !voucher?.ok)} onClick={onClose} className={`${primary} col-start-2`}>
          Done
        </button>
      </div>
    </Sheet>
  );
}

export function DiscardDialog({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <Sheet name="Discard this order?" role="alertdialog" onClose={onKeep}>
      <p>Nothing has been saved yet.</p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onKeep} className={secondary}>
          Keep going
        </button>
        <button type="button" onClick={onDiscard} className={danger}>
          Discard order
        </button>
      </div>
    </Sheet>
  );
}
