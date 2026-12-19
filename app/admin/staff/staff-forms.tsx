'use client';
// The Staff area's forms: the ones inside its dialogs (each closes its dialog once saved) and the in-row actions.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { parsePesos, peso } from '@/domain/money';
import { FieldError, useCommand } from '@/ui/feedback';
import { Icon } from '@/ui/icons';
import { ConfirmDialog } from '@/ui/kit';
import {
  addShiftAction,
  addStaffAction,
  adjustAdvanceAction,
  approveAllOvertimeAction,
  approveOvertimeAction,
  approvePayrollAction,
  correctAttendanceAction,
  generatePayrollAction,
  giveAdvanceAction,
  payPayrollAction,
  saveStaffPayAction,
  setStaffPinAction,
  updatePayrollLineAction,
  updateStaffAction,
} from '../actions';
import s from '../money/money.module.css';
import t from './staff.module.css';

type Person = { id: string; name: string };

/** Signed pesos: "-50" lowers. */
const signedPesos = (text: string) => {
  const neg = /^\s*[-−]/.test(text);
  const v = parsePesos(text.replace(/^[\s−-]+/, ''));
  return v === undefined ? NaN : neg ? -v : v;
};
const pesosIn = (c: number) => (c ? (c / 100).toFixed(2) : '');
const pinProps = { inputMode: 'numeric' as const, maxLength: 4, pattern: '\\d{4}', autoComplete: 'off', placeholder: '4 digits' };

function Foot({ closeHref, pending, label }: { closeHref: string; pending: boolean; label: string }) {
  return (
    <div className={s.dlgFoot}>
      <Link href={closeHref} scroll={false} className={`${s.btn} ${s.ghost}`}>
        Cancel
      </Link>
      <button type="submit" disabled={pending} className={`${s.btn} ${s.primary}`}>
        {pending ? 'Saving…' : label}
      </button>
    </div>
  );
}

// ── People ────────────────────────────────────────────────────────────────
type StaffFields = { id: string; name: string; dailyRate: number; allowance: number; allowanceType: 'per_day' | 'per_payday'; shiftStart: string; shiftEnd: string };

/** Add staff, or edit one: name, pay, shift and PIN in one form. */
export function StaffForm({ staff, closeHref }: { staff?: StaffFields; closeHref: string }) {
  const router = useRouter();
  const [name, setName] = useState(staff?.name ?? '');
  const [rate, setRate] = useState(pesosIn(staff?.dailyRate ?? 0));
  const [allowance, setAllowance] = useState(pesosIn(staff?.allowance ?? 0));
  const [type, setType] = useState<StaffFields['allowanceType']>(staff?.allowanceType ?? 'per_day');
  const [start, setStart] = useState(staff?.shiftStart ?? '09:00');
  const [end, setEnd] = useState(staff?.shiftEnd ?? '18:00');
  const [pin, setPin] = useState('');
  const add = useCommand(addStaffAction, { quiet: !!staff });
  const rename = useCommand(updateStaffAction, { quiet: true });
  const pay = useCommand(saveStaffPayAction, { quiet: !staff });
  const reset = useCommand(setStaffPinAction);
  const pending = add.pending || rename.pending || pay.pending || reset.pending;
  const errors = { ...add.errors, ...rename.errors, ...pay.errors, ...reset.errors };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let id = staff?.id;
    if (!id) {
      const r = await add.run({ name, pin });
      if (r?.kind !== 'success') return;
      id = r.data.id;
    } else if (name.trim() !== staff!.name) {
      if ((await rename.run({ staffId: id, name, active: true }))?.kind !== 'success') return;
    }
    const p = await pay.run({ staffId: id, dailyRate: parsePesos(rate) ?? 0, allowanceType: type, allowance: parsePesos(allowance) ?? 0, shiftStart: start, shiftEnd: end });
    if (p?.kind !== 'success') {
      // A new person was added already; carry on in their edit dialog.
      if (!staff) router.replace(`/admin/staff?do=edit&id=${id}`, { scroll: false });
      return;
    }
    if (staff && pin && (await reset.run({ staffId: id, pin }))?.kind !== 'success') return;
    router.push(closeHref, { scroll: false });
  }

  return (
    <form onSubmit={submit} className={s.form} aria-label={staff ? `Edit ${staff.name}` : 'Add staff'}>
      <div className={s.formRow}>
        <label className={`${s.label} ${s.wide}`}>
          Name
          <input className={s.input} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
          <FieldError error={errors.name} />
        </label>
        <label className={s.label}>
          Daily rate (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={rate} onChange={(e) => setRate(e.target.value)} aria-invalid={!!errors.dailyRate} />
          <FieldError error={errors.dailyRate} />
        </label>
        <label className={s.label}>
          Allowance (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={allowance} onChange={(e) => setAllowance(e.target.value)} aria-invalid={!!errors.allowance} />
          <FieldError error={errors.allowance} />
        </label>
        <label className={`${s.label} ${s.wide}`}>
          Allowance is
          <select className={s.input} value={type} onChange={(e) => setType(e.target.value as StaffFields['allowanceType'])}>
            <option value="per_payday">Fixed per payday</option>
            <option value="per_day">Per day worked</option>
          </select>
        </label>
        <label className={s.label}>
          Shift starts
          <input type="time" className={s.input} value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={!!errors.shiftStart} />
          <FieldError error={errors.shiftStart} />
        </label>
        <label className={s.label}>
          Shift ends
          <input type="time" className={s.input} value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={!!errors.shiftEnd} />
          <FieldError error={errors.shiftEnd} />
        </label>
        <label className={`${s.label} ${s.wide}`}>
          {staff ? 'New PIN (optional)' : '4-digit PIN'}
          <input className={s.input} {...pinProps} value={pin} onChange={(e) => setPin(e.target.value)} aria-invalid={!!errors.pin} />
          <FieldError error={errors.pin} />
        </label>
      </div>
      {staff && (
        <p className={s.dlgCtx}>
          Leave the PIN empty to keep the current one. <SetActive staff={staff} active={false} label={`Deactivate ${staff.name.split(' ')[0]}`} />
        </p>
      )}
      <Foot closeHref={closeHref} pending={pending} label={staff ? 'Save changes' : 'Add staff'} />
    </form>
  );
}

/** Deactivate (hidden from the tablet) or reactivate someone. */
export function SetActive({ staff, active, label }: { staff: Person; active: boolean; label: string }) {
  const router = useRouter();
  const { run, pending } = useCommand(updateStaffAction);
  return (
    <button
      type="button"
      disabled={pending}
      className={`${s.link} ${t.linkBtn}`}
      onClick={async () => {
        if ((await run({ staffId: staff.id, name: staff.name, active }))?.kind === 'success') router.push('/admin/staff', { scroll: false });
      }}
    >
      {label}
    </button>
  );
}

// ── Attendance ────────────────────────────────────────────────────────────
/** "Approve 1h 15m": approves all the time after the shift. Less goes through the "Approve less" dialog. */
export function ApproveOvertime({ attendanceId, minutes, label }: { attendanceId: string; minutes: number; label: string }) {
  const router = useRouter();
  const { run, pending } = useCommand(approveOvertimeAction);
  return (
    <button
      type="button"
      className={t.mini}
      disabled={pending}
      onClick={async () => {
        if ((await run({ attendanceId, minutes }))?.kind === 'success') router.refresh();
      }}
    >
      Approve {label}
    </button>
  );
}

/** Approve part of a shift's overtime: one of the choices (30-minute steps, or all of it). Saved choices can be changed. */
export function OvertimeForm({ attendanceId, approved, options, closeHref }: { attendanceId: string; approved: number; options: { minutes: number; label: string }[]; closeHref: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState(approved);
  const { run, pending, errors } = useCommand(approveOvertimeAction);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (picked !== approved && (await run({ attendanceId, minutes: picked }))?.kind !== 'success') return;
    router.push(closeHref, { scroll: false });
    router.refresh();
  }
  return (
    <form onSubmit={submit} className={s.form} aria-label="Approve overtime">
      <div className={s.chips} role="group" aria-label="Overtime to approve">
        {options.map((o) => (
          <button key={o.minutes} type="button" className={s.chip} aria-pressed={picked === o.minutes} onClick={() => setPicked(o.minutes)}>
            {o.label}
          </button>
        ))}
      </div>
      <FieldError error={errors.minutes} />
      <Foot closeHref={closeHref} pending={pending} label="Save" />
    </form>
  );
}

/** Every overtime still waiting in the period, in one go, after a confirm. */
export function ApproveAllOvertime({ items, label }: { items: { attendanceId: string; minutes: number }[]; label: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const { run, pending } = useCommand(approveAllOvertimeAction);
  return (
    <>
      <button type="button" className={s.btn} onClick={() => setAsking(true)}>
        Approve all overtime
      </button>
      {asking && (
        <ConfirmDialog
          title="Approve all overtime?"
          detail={`${items.length} ${items.length === 1 ? 'shift' : 'shifts'}, ${label} in all, will count as overtime in payroll. You can still change one with Correct.`}
          confirmLabel="Approve all"
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={async () => {
            await run({ items });
            setAsking(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/** "YYYY-MM-DDTHH:MM" in Manila time, for a datetime-local input. */
const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 8 * 3_600_000).toISOString().slice(0, 16) : '');

/** Correct a clock-in or clock-out with a reason, and set how much of the time after the shift counts as overtime. */
export function CorrectForm({ day, closeHref }: { day: { attendanceId: string; clockIn: string; clockOut: string | null; extraMinutes: number; approvedOvertimeMinutes: number }; closeHref: string }) {
  const router = useRouter();
  const [clockIn, setClockIn] = useState(local(day.clockIn));
  const [clockOut, setClockOut] = useState(local(day.clockOut));
  const [reason, setReason] = useState('');
  const [ot, setOt] = useState(String(day.approvedOvertimeMinutes || ''));
  const correct = useCommand(correctAttendanceAction);
  const approve = useCommand(approveOvertimeAction);
  const timesChanged = clockIn !== local(day.clockIn) || clockOut !== local(day.clockOut);
  const otChanged = day.extraMinutes > 0 && Number(ot || 0) !== day.approvedOvertimeMinutes;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (timesChanged && (await correct.run({ attendanceId: day.attendanceId, clockIn, clockOut: clockOut || null, reason }))?.kind !== 'success') return;
    if (otChanged && (await approve.run({ attendanceId: day.attendanceId, minutes: Number(ot || 0) }))?.kind !== 'success') return;
    router.push(closeHref, { scroll: false });
  }

  return (
    <form onSubmit={submit} className={s.form} aria-label="Correct attendance">
      <div className={s.formRow}>
        <label className={s.label}>
          Clock-in
          <input type="datetime-local" className={s.input} value={clockIn} onChange={(e) => setClockIn(e.target.value)} aria-invalid={!!correct.errors.clockIn} />
          <FieldError error={correct.errors.clockIn} />
        </label>
        <label className={s.label}>
          Clock-out
          <input type="datetime-local" className={s.input} value={clockOut} onChange={(e) => setClockOut(e.target.value)} aria-invalid={!!correct.errors.clockOut} />
          <FieldError error={correct.errors.clockOut} />
        </label>
        <label className={`${s.label} ${s.wide}`}>
          Reason {timesChanged ? '' : '(only if you change the times)'}
          <input className={s.input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Forgot to clock out" aria-invalid={!!correct.errors.reason} />
          <FieldError error={correct.errors.reason} />
        </label>
        {day.extraMinutes > 0 && (
          <label className={`${s.label} ${s.wide}`}>
            Overtime to pay (minutes, of {day.extraMinutes} after the shift)
            <input className={s.input} inputMode="numeric" value={ot} onChange={(e) => setOt(e.target.value)} aria-invalid={!!approve.errors.minutes} />
            <FieldError error={approve.errors.minutes} />
          </label>
        )}
      </div>
      <Foot closeHref={closeHref} pending={correct.pending || approve.pending} label="Save" />
    </form>
  );
}

/** A shift nobody clocked: who, when, and why. */
export function AddShiftForm({ staff, day, closeHref }: { staff: Person[]; day: string; closeHref: string }) {
  const router = useRouter();
  const [staffId, setStaffId] = useState(staff[0]?.id ?? '');
  const [clockIn, setClockIn] = useState(`${day}T08:00`);
  const [clockOut, setClockOut] = useState(`${day}T17:00`);
  const [reason, setReason] = useState('');
  const add = useCommand(addShiftAction);
  return (
    <form
      className={s.form}
      aria-label="Add a missed shift"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await add.run({ staffId, clockIn, clockOut, reason }))?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={`${s.label} ${s.wide}`}>
          Who worked
          <select className={s.input} value={staffId} onChange={(e) => setStaffId(e.target.value)} aria-invalid={!!add.errors.staffId}>
            {staff.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <FieldError error={add.errors.staffId} />
        </label>
        <label className={s.label}>
          Clock-in
          <input type="datetime-local" className={s.input} value={clockIn} onChange={(e) => setClockIn(e.target.value)} aria-invalid={!!add.errors.clockIn} />
          <FieldError error={add.errors.clockIn} />
        </label>
        <label className={s.label}>
          Clock-out
          <input type="datetime-local" className={s.input} value={clockOut} onChange={(e) => setClockOut(e.target.value)} aria-invalid={!!add.errors.clockOut} />
          <FieldError error={add.errors.clockOut} />
        </label>
        <label className={`${s.label} ${s.wide}`}>
          Reason
          <input className={s.input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The tablet was down" aria-invalid={!!add.errors.reason} />
          <FieldError error={add.errors.reason} />
        </label>
      </div>
      <Foot closeHref={closeHref} pending={add.pending} label="Add shift" />
    </form>
  );
}

// ── Payroll ───────────────────────────────────────────────────────────────
/** Starts on the last pay period that has ended; one still running can't be paid yet. */
export function GenerateForm({ initial, closeHref }: { initial: string; closeHref: string }) {
  const router = useRouter();
  const [day, setDay] = useState(initial);
  const { run, pending, errors } = useCommand(generatePayrollAction);
  return (
    <form
      className={s.form}
      aria-label="Generate a payroll"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ day });
        if (r?.kind === 'success') router.push(`/admin/payroll?run=${r.data.runId}`, { scroll: false });
      }}
    >
      <label className={s.label}>
        Any day in the pay period
        <input type="date" className={s.input} value={day} onChange={(e) => setDay(e.target.value)} aria-invalid={!!errors.day} />
        <FieldError error={errors.day} />
      </label>
      <Foot closeHref={closeHref} pending={pending} label="Generate payroll" />
    </form>
  );
}

export function LineForm({ line, closeHref }: { line: { id: string; adjustment: number; adjustmentReason: string | null; advanceDeduction: number }; closeHref: string }) {
  const router = useRouter();
  const [adjustment, setAdjustment] = useState(line.adjustment ? (line.adjustment / 100).toFixed(2) : '');
  const [reason, setReason] = useState(line.adjustmentReason ?? '');
  const [deduction, setDeduction] = useState((line.advanceDeduction / 100).toFixed(2));
  const { run, pending, errors } = useCommand(updatePayrollLineAction);
  return (
    <form
      className={s.form}
      aria-label="Edit payroll line"
      onSubmit={async (e) => {
        e.preventDefault();
        const adj = adjustment.trim() ? signedPesos(adjustment) : 0;
        const r = await run({ lineId: line.id, adjustment: Number.isNaN(adj) ? 0 : adj, adjustmentReason: reason, advanceDeduction: parsePesos(deduction) ?? 0 });
        if (r?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={s.label}>
          Adjustment (₱, − to lower)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={adjustment} onChange={(e) => setAdjustment(e.target.value)} />
        </label>
        <label className={s.label}>
          Deduct from advances (₱)
          <input className={s.input} inputMode="decimal" value={deduction} onChange={(e) => setDeduction(e.target.value)} aria-invalid={!!errors.advanceDeduction} />
          <FieldError error={errors.advanceDeduction} />
        </label>
        <label className={`${s.label} ${s.wide}`}>
          Reason for the adjustment
          <input className={s.input} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!errors.adjustmentReason} />
          <FieldError error={errors.adjustmentReason} />
        </label>
      </div>
      <Foot closeHref={closeHref} pending={pending} label="Save line" />
    </form>
  );
}

export function ApproveRun({ runId, secondary }: { runId: string; secondary?: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const { run, pending } = useCommand(approvePayrollAction);
  return (
    <>
      <button type="button" className={secondary ? s.btn : `${s.btn} ${s.primary}`} onClick={() => setAsking(true)}>
        {secondary ? 'Approve only, pay later' : 'Approve payroll'}
      </button>
      {asking && (
        <ConfirmDialog
          title="Approve this payroll?"
          detail="Every line is final once approved, and advance deductions come off the staff balances."
          confirmLabel="Approve"
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={async () => {
            await run({ runId });
            setAsking(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/** Records the payout; on a draft (`approve`) it approves and pays in one step. */
export function PayRun({ runId, net, owners, approve }: { runId: string; net: number; owners: Person[]; approve?: boolean }) {
  const router = useRouter();
  const [paidFrom, setPaidFrom] = useState('shop');
  const [asking, setAsking] = useState(false);
  const { run, pending, errors } = useCommand(payPayrollAction);
  const payer = paidFrom === 'shop' ? 'shop cash' : paidFrom === 'shop:gcash' ? 'the shop GCash' : owners.find((o) => `owner:${o.id}` === paidFrom)?.name;
  return (
    <div className={t.approveDo}>
      <label className={s.label}>
        Paid from
        <select className={s.input} value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)}>
          <option value="shop">Shop cash (drawer)</option>
          <option value="shop:gcash">Shop GCash</option>
          {owners.map((o) => (
            <option key={o.id} value={`owner:${o.id}`}>
              {o.name} (personally)
            </option>
          ))}
        </select>
        <FieldError error={errors.paidFrom} />
      </label>
      <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => setAsking(true)}>
        {approve ? 'Approve and pay' : 'Record payout'} · {peso(net)}
      </button>
      {asking && (
        <ConfirmDialog
          title={`${approve ? 'Approve and pay' : 'Pay'} ${peso(net)} from ${payer}?`}
          detail={`${approve ? 'Every line becomes final and advance deductions come off the staff balances. ' : ''}A payroll is paid once. This updates the drawer or that owner’s balance.`}
          confirmLabel={approve ? 'Approve and pay' : 'Record payout'}
          pending={pending}
          onCancel={() => setAsking(false)}
          onConfirm={async () => {
            await run({ runId, paidFrom, approve });
            setAsking(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

// ── Cash advances ─────────────────────────────────────────────────────────
export function GiveAdvanceForm({ staff, owners, picked, closeHref, context }: { staff: Person[]; owners: Person[]; picked?: string; closeHref: string; context: React.ReactNode }) {
  const router = useRouter();
  const [staffId, setStaffId] = useState(picked ?? staff[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [paidFrom, setPaidFrom] = useState('shop');
  const { run, pending, errors } = useCommand(giveAdvanceAction);
  return (
    <form
      className={s.form}
      aria-label="Give a cash advance"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run({ staffId, amount: parsePesos(amount) ?? NaN, paidFrom }))?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={s.label}>
          Staff
          <select className={s.input} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            {staff.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <FieldError error={errors.staffId} />
        </label>
        <label className={s.label}>
          Amount (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
          <FieldError error={errors.amount} />
        </label>
        <label className={`${s.label} ${s.wide}`}>
          Paid from
          <select className={s.input} value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)}>
            <option value="shop">Shop cash (drawer)</option>
          <option value="shop:gcash">Shop GCash</option>
            {owners.map((o) => (
              <option key={o.id} value={`owner:${o.id}`}>
                {o.name} (personally)
              </option>
            ))}
          </select>
          <FieldError error={errors.paidFrom} />
        </label>
      </div>
      {context}
      <Foot closeHref={closeHref} pending={pending} label="Give advance" />
    </form>
  );
}

export function AdjustAdvanceForm({ staffId, closeHref, context }: { staffId: string; closeHref: string; context: React.ReactNode }) {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const { run, pending, errors } = useCommand(adjustAdvanceAction);
  return (
    <form
      className={s.form}
      aria-label="Adjust the balance"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run({ staffId, amount: signedPesos(amount), reason }))?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={s.label}>
          Amount (₱, − to lower)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
          <FieldError error={errors.amount} />
        </label>
        <label className={s.label}>
          Reason
          <input className={s.input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Balance from the workbook" aria-invalid={!!errors.reason} />
          <FieldError error={errors.reason} />
        </label>
      </div>
      {context}
      <Foot closeHref={closeHref} pending={pending} label="Save adjustment" />
    </form>
  );
}

/** One dropdown for every payroll instead of a row of pills that grows each pay period. Each choice is a link, so back works. */
export function PeriodSelect({ value, options }: { value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  return (
    <label className="relative w-fit max-w-full">
      <span className="sr-only">Pay period</span>
      <Icon name="calendar" className="pointer-events-none absolute top-1/2 left-3 z-[1] size-[18px] -translate-y-1/2 text-ink-muted" />
      <select
        value={value}
        onChange={(e) => router.push(options.find((o) => o.value === e.target.value)!.href, { scroll: false })}
        className="min-h-11 max-w-full rounded-xl border-[1.5px] border-line-strong bg-white pr-3 pl-10 text-[15px] font-bold text-ink hover:border-soap"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
