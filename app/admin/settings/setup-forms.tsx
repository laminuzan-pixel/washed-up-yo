'use client';
// The Setup area's forms: the ones inside its dialogs (each closes its dialog once saved) and the in-row actions.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ExpenseGroup } from '@/db/schema';
import { parsePesos } from '@/domain/money';
import type { Bracket } from '@/domain/pricing';
import { FieldError, useCommand } from '@/ui/feedback';
import { ConfirmDialog } from '@/ui/kit';
import {
  disconnectDeviceAction,
  resolveSyncProblemAction,
  registerDeviceAction,
  saveAddOnAction,
  saveCategoryAction,
  saveServiceAction,
  saveVoucherAction,
  setOwnerPinAction,
  setVoucherActiveAction,
  singleUseVoucherAction,
} from '../actions';
import s from '../money/money.module.css';
import t from '../staff/staff.module.css';
import u from './setup.module.css';

const pesosIn = (c: number) => (c ? (c / 100).toFixed(2) : '');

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

const X = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// ── General ───────────────────────────────────────────────────────────────
export function FeeForm({ initial, closeHref }: { initial: { label: string; brackets: Bracket[] }; closeHref: string }) {
  const router = useRouter();
  const [label, setLabel] = useState(initial.label);
  const [rows, setRows] = useState(initial.brackets.map((b) => ({ fromKg: String(b.fromKg), fee: (b.fee / 100).toFixed(2) })));
  const { run, pending, errors } = useCommand(saveAddOnAction);
  const set = (i: number, k: 'fromKg' | 'fee', v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <form
      className={s.form}
      aria-label="Add-on fee"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ label, brackets: rows.map((x) => ({ fromKg: Number(x.fromKg), fee: parsePesos(x.fee) ?? NaN })) });
        if (r?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <label className={s.label}>
        Name customers see
        <input className={s.input} value={label} onChange={(e) => setLabel(e.target.value)} aria-invalid={!!errors.label} />
        <FieldError error={errors.label} />
      </label>
      <div className={`${u.brow} ${u.browHead}`} aria-hidden="true">
        <span>From kg</span>
        <span>Fee (₱)</span>
        <span />
      </div>
      {rows.map((r, i) => (
        <div key={i} className={u.brow}>
          <input className={s.input} inputMode="decimal" aria-label={`Bracket ${i + 1} from kg`} value={r.fromKg} onChange={(e) => set(i, 'fromKg', e.target.value)} />
          <input className={s.input} inputMode="decimal" aria-label={`Bracket ${i + 1} fee`} value={r.fee} onChange={(e) => set(i, 'fee', e.target.value)} />
          <button type="button" className={u.x} aria-label={`Remove bracket ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
            <X />
          </button>
        </div>
      ))}
      <FieldError error={errors.brackets} />
      <div>
        <button type="button" className={`${t.mini} ${t.miniGhost}`} onClick={() => setRows((rs) => [...rs, { fromKg: '', fee: '' }])}>
          Add a bracket
        </button>
      </div>
      <Foot closeHref={closeHref} pending={pending} label="Save fee table" />
    </form>
  );
}

export function PinForm({ closeHref }: { closeHref: string }) {
  const router = useRouter();
  const [pin, setPin] = useState('');
  const { run, pending, errors } = useCommand(setOwnerPinAction);
  return (
    <form
      className={s.form}
      aria-label="Change your PIN"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run({ pin }))?.kind === 'success') {
          router.push(closeHref, { scroll: false });
          router.refresh();
        }
      }}
    >
      <label className={s.label}>
        New 4-digit PIN
        <input className={s.input} inputMode="numeric" maxLength={4} pattern="\d{4}" autoComplete="off" placeholder="4 digits" value={pin} onChange={(e) => setPin(e.target.value)} aria-invalid={!!errors.pin} />
        <FieldError error={errors.pin} />
      </label>
      <Foot closeHref={closeHref} pending={pending} label="Save PIN" />
    </form>
  );
}

// ── Services ──────────────────────────────────────────────────────────────
type ServiceFields = { id: string; name: string; unit: 'kg' | 'piece'; rate: number; minimumCharge: number; active: boolean };

export function ServiceForm({ service, closeHref, context }: { service?: ServiceFields; closeHref: string; context?: React.ReactNode }) {
  const router = useRouter();
  const [name, setName] = useState(service?.name ?? '');
  const [unit, setUnit] = useState<ServiceFields['unit']>(service?.unit ?? 'kg');
  const [rate, setRate] = useState(pesosIn(service?.rate ?? 0));
  const [minimum, setMinimum] = useState(pesosIn(service?.minimumCharge ?? 0));
  const [active, setActive] = useState(service?.active ?? true);
  const { run, pending, errors } = useCommand(saveServiceAction);
  return (
    <form
      className={s.form}
      aria-label={service ? `Edit ${service.name}` : 'Add a service'}
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ id: service?.id, name, unit, rate: parsePesos(rate) ?? NaN, minimumCharge: parsePesos(minimum) ?? 0, active });
        if (r?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={`${s.label} ${s.wide}`}>
          Name
          <input className={s.input} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
          <FieldError error={errors.name} />
        </label>
        <label className={s.label}>
          Charged per
          <select className={s.input} value={unit} onChange={(e) => setUnit(e.target.value as ServiceFields['unit'])}>
            <option value="kg">kg</option>
            <option value="piece">piece</option>
          </select>
        </label>
        <label className={s.label}>
          Rate (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={rate} onChange={(e) => setRate(e.target.value)} aria-invalid={!!errors.rate} />
          <FieldError error={errors.rate} />
        </label>
        <label className={s.label}>
          Minimum (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={minimum} onChange={(e) => setMinimum(e.target.value)} aria-invalid={!!errors.minimumCharge} />
          <FieldError error={errors.minimumCharge} />
        </label>
        <label className={`${u.toggle} ${u.end}`}>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          On, can be picked
        </label>
      </div>
      {context}
      <Foot closeHref={closeHref} pending={pending} label={service ? 'Save service' : 'Add service'} />
    </form>
  );
}

// ── Vouchers ──────────────────────────────────────────────────────────────
type VoucherFields = {
  id: string;
  code: string;
  kind: 'fixed' | 'percent';
  value: number;
  minimumServices: number;
  startsOn: string | null;
  endsOn: string | null;
  useLimit: number | null;
  oncePerCustomer: boolean;
  active: boolean;
  note: string | null;
};

export function VoucherForm({ voucher, closeHref }: { voucher?: VoucherFields; closeHref: string }) {
  const router = useRouter();
  const [code, setCode] = useState(voucher?.code ?? '');
  const [kind, setKind] = useState<'fixed' | 'percent'>(voucher?.kind ?? 'fixed');
  const [value, setValue] = useState(voucher ? (voucher.kind === 'fixed' ? pesosIn(voucher.value) : String(voucher.value)) : '');
  const [minimum, setMinimum] = useState(pesosIn(voucher?.minimumServices ?? 0));
  const [startsOn, setStartsOn] = useState(voucher?.startsOn ?? '');
  const [endsOn, setEndsOn] = useState(voucher?.endsOn ?? '');
  const [limit, setLimit] = useState(voucher?.useLimit ? String(voucher.useLimit) : '');
  const [once, setOnce] = useState(voucher?.oncePerCustomer ?? false);
  const [active, setActive] = useState(voucher?.active ?? true);
  const { run, pending, errors } = useCommand(saveVoucherAction);
  return (
    <form
      className={s.form}
      aria-label={voucher ? `Edit ${voucher.code}` : 'New voucher'}
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({
          id: voucher?.id,
          code,
          kind,
          value: kind === 'fixed' ? (parsePesos(value) ?? NaN) : Number(value),
          minimumServices: parsePesos(minimum) ?? 0,
          startsOn: startsOn || null,
          endsOn: endsOn || null,
          useLimit: limit ? Number(limit) : null,
          oncePerCustomer: once,
          active,
          note: voucher?.note ?? null,
        });
        if (r?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <div className={s.formRow}>
        <label className={`${s.label} ${s.wide}`}>
          Code
          <input className={`${s.input} ${u.code} ${u.upper}`} placeholder="e.g. SUKI10" value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={!!errors.code} />
          <FieldError error={errors.code} />
        </label>
        <label className={s.label}>
          Discount
          <select className={s.input} value={kind} onChange={(e) => setKind(e.target.value as 'fixed' | 'percent')}>
            <option value="fixed">Pesos off</option>
            <option value="percent">Percent off</option>
          </select>
        </label>
        <label className={s.label}>
          {kind === 'fixed' ? 'Amount (₱)' : 'Percent (%)'}
          <input className={s.input} inputMode="decimal" placeholder={kind === 'fixed' ? '0.00' : '10'} value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!errors.value} />
          <FieldError error={errors.value} />
        </label>
        <label className={s.label}>
          Starts on
          <input type="date" className={s.input} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          <FieldError error={errors.startsOn} />
        </label>
        <label className={s.label}>
          Ends on
          <input type="date" className={s.input} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} aria-invalid={!!errors.endsOn} />
          <FieldError error={errors.endsOn} />
        </label>
        <label className={s.label}>
          Minimum order total (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={minimum} onChange={(e) => setMinimum(e.target.value)} aria-invalid={!!errors.minimumServices} />
          <FieldError error={errors.minimumServices} />
        </label>
        <label className={s.label}>
          Total uses
          <input className={s.input} inputMode="numeric" placeholder="No limit" value={limit} onChange={(e) => setLimit(e.target.value)} aria-invalid={!!errors.useLimit} />
          <FieldError error={errors.useLimit} />
        </label>
        <label className={u.toggle}>
          <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} />
          Once per customer
        </label>
        <label className={u.toggle}>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          On
        </label>
      </div>
      <Foot closeHref={closeHref} pending={pending} label="Save voucher" />
    </form>
  );
}

/** A one-time code for one customer: amount and who it's for, then the code to give them. */
export function SingleUseForm({ closeHref }: { closeHref: string }) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [made, setMade] = useState<string | null>(null);
  const { run, pending, errors } = useCommand(singleUseVoucherAction);
  if (made)
    return (
      <div className={s.form}>
        <p className={u.made} role="status">
          Give the customer this code. It works once.
          <b>{made}</b>
        </p>
        <div className={s.dlgFoot}>
          <span />
          <Link href={closeHref} scroll={false} className={`${s.btn} ${s.primary}`}>
            Done
          </Link>
        </div>
      </div>
    );
  return (
    <form
      className={s.form}
      aria-label="Single-use voucher"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ value: parsePesos(value) ?? NaN, note });
        if (r?.kind === 'success') {
          setMade(r.data.code);
          router.refresh();
        }
      }}
    >
      <div className={s.formRow}>
        <label className={s.label}>
          Amount off (₱)
          <input className={s.input} inputMode="decimal" placeholder="0.00" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!errors.value} />
          <FieldError error={errors.value} />
        </label>
        <label className={s.label}>
          For whom / why
          <input className={s.input} placeholder="e.g. Aling Nena, lost sock" value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={!!errors.note} />
          <FieldError error={errors.note} />
        </label>
      </div>
      <Foot closeHref={closeHref} pending={pending} label="Make the code" />
    </form>
  );
}

/** "Turn off" / "Turn on" in a voucher's row. */
export function VoucherSwitch({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const { run, pending } = useCommand(setVoucherActiveAction);
  return (
    <button
      type="button"
      className={`${s.link} ${t.linkBtn}`}
      disabled={pending}
      onClick={async () => {
        if ((await run({ id, active: !active }))?.kind === 'success') router.refresh();
      }}
    >
      {active ? 'Turn off' : 'Turn on'}
    </button>
  );
}

// ── Expense categories ────────────────────────────────────────────────────
export function CategoryForm({ category, groups, closeHref }: { category?: { id: string; name: string; group: ExpenseGroup }; groups: readonly ExpenseGroup[]; closeHref: string }) {
  const router = useRouter();
  const [name, setName] = useState(category?.name ?? '');
  const [group, setGroup] = useState<ExpenseGroup>(category?.group ?? 'Supplies');
  const { run, pending, errors } = useCommand(saveCategoryAction);
  return (
    <form
      className={s.form}
      aria-label={category ? `Edit ${category.name}` : 'Add a category'}
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run({ id: category?.id, name, group }))?.kind === 'success') router.push(closeHref, { scroll: false });
      }}
    >
      <label className={s.label}>
        Name
        <input className={s.input} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
        <FieldError error={errors.name} />
      </label>
      <label className={s.label}>
        Group in reports
        <select className={s.input} value={group} onChange={(e) => setGroup(e.target.value as ExpenseGroup)}>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <Foot closeHref={closeHref} pending={pending} label={category ? 'Save category' : 'Add category'} />
    </form>
  );
}

// ── Shop device ───────────────────────────────────────────────────────────
export function RegisterDeviceForm({ closeHref }: { closeHref: string }) {
  const [name, setName] = useState('Counter tablet');
  const [confirm, setConfirm] = useState<{ title: string; detail: string; token: string } | null>(null);
  const { run, pending, errors } = useCommand(registerDeviceAction);
  const register = async (confirmToken?: string) => {
    const r = await run({ name, confirmToken });
    setConfirm(r?.kind === 'confirm' ? r : null);
    // A full load, so the new device cookie and the signed-out session both apply to what comes next.
    if (r?.kind === 'success') window.location.assign('/counter');
  };
  return (
    <form
      className={s.form}
      aria-label="Use this browser as the shop device"
      onSubmit={(e) => {
        e.preventDefault();
        register();
      }}
    >
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          detail={confirm.detail}
          confirmLabel="Connect this one anyway"
          danger
          pending={pending}
          onCancel={() => setConfirm(null)}
          onConfirm={() => register(confirm.token)}
        />
      )}
      <label className={s.label}>
        Device name
        <input className={s.input} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
        <FieldError error={errors.name} />
      </label>
      <p className={s.dlgCtx}>You’ll be signed out here. This browser will show only the counter screens.</p>
      <Foot closeHref={closeHref} pending={pending} label="Make this the shop device" />
    </form>
  );
}

export function ResolveSyncProblem({ id, title }: { id: string; title: string }) {
  const { run, pending } = useCommand(resolveSyncProblemAction);
  return (
    <button type="button" className={`${t.mini} ${t.miniGhost}`} aria-label={`Mark resolved: ${title}`} disabled={pending} onClick={() => run({ id })}>
      Mark resolved
    </button>
  );
}

export function DisconnectDevice({ id, name, addedOn }: { id: string; name: string; addedOn: string }) {
  const [confirming, setConfirming] = useState(false);
  const { run, pending } = useCommand(disconnectDeviceAction);
  return (
    <>
      <button type="button" className={`${t.mini} ${t.miniGhost}`} aria-label={`Disconnect ${name}, set up ${addedOn}`} onClick={() => setConfirming(true)}>
        Disconnect
      </button>
      {confirming && (
        <ConfirmDialog
          title={`Disconnect ${name}?`}
          detail={`The device set up ${addedOn} can’t use the counter again unless an owner sets it up again. Its orders and shifts are kept.`}
          confirmLabel="Disconnect"
          danger
          pending={pending}
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            await run({ deviceId: id });
            setConfirming(false);
          }}
        />
      )}
    </>
  );
}
