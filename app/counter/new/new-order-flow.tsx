'use client';
// New order, weigh first: load → customer → payment, all filling in a bag tag. An error returns to the step it's about.
import { useEffect, useRef, useState } from 'react';
import { addToTag, pressKey, previewSplit } from '@/domain/intake';
import { peso } from '@/domain/money';
import { priceOrder, roundUpPeso, type Bracket, type PriceableService } from '@/domain/pricing';
import { shortDay } from '@/domain/time';
import type { CommandResult } from '@/domain/result';
import type { CustomerSummary } from '@/modules/customers';
import type { PlaceOrderInput } from '@/modules/orders';
import { useCommand } from '@/ui/feedback';
import { previewPayment } from '../payment-fields';
import { BagTag, type Step } from './bag-tag';
import { CustomerStep, type Picked } from './customer-step';
import { DiscardDialog, ExtrasDialog, type VoucherCheck } from './intake-dialogs';
import { barButton, heading, IntakeBar, primary, ring, type AtCounter } from './intake-ui';
import { methodNames, PaymentStep, type IntakeMethod, type SplitTarget } from './payment-step';
import { WeighStep } from './weigh-step';

const STEPS: Step[] = ['load', 'name', 'pay'];
const NEXT_LABEL = { load: 'Next: customer', name: 'Next: payment' };
type Field = Step | 'voucher' | 'pickupOn' | 'gcash';
const fieldOf: Record<string, Field> = { customer: 'name', lines: 'load', method: 'pay', amount: 'pay', gcash: 'gcash', voucher: 'voucher', pickupOn: 'pickupOn' };

export type SavedOrder = { orderId: string; number: string; customerName: string; total: number; change: number };

/**
 * Where the flow runs: the counter, against the tablet's own copy, or an owner's dashboard, against the shop's records.
 * Everything else, the steps and their rules, is the same.
 */
export type IntakePlace = {
  placeOrder: (input: PlaceOrderInput & { idempotencyKey: string }) => Promise<CommandResult<SavedOrder>>;
  checkVoucher: (input: { code: string; customerId: string | null; total: number }) => Promise<VoucherCheck>;
  searchCustomers: (query: string) => Promise<CustomerSummary[]>;
  navigate: (href: string, opts?: { replace?: boolean }) => void;
  /** Where Cancel goes. */
  home: string;
  /** Where a saved order goes next. */
  savedHref: (saved: SavedOrder) => string;
  /** The counter's bar, with its "who's at the counter" switch; without it, the dashboard's plain heading. */
  switchHref?: string;
};

export function NewOrderFlow({
  place,
  services,
  brackets,
  addOnLabel,
  recent,
  person,
  days,
}: {
  place: IntakePlace;
  services: PriceableService[];
  brackets: Bracket[];
  addOnLabel: string;
  recent: CustomerSummary[];
  person: AtCounter;
  /** The pickup-date buttons, in Manila days. */
  days: { day: string; name: string }[];
}) {

  const [step, setStep] = useState<Step>('load');
  // Which way the last step change went; none yet, so the first step doesn't slide in.
  const [back, setBack] = useState<boolean | null>(null);
  const [typed, setTyped] = useState('');
  // Each bag weighed, per service: Remove takes off the last bag, not every bag of that service.
  const [bags, setBags] = useState<Record<string, number[]>>({});
  const qty = Object.fromEntries(Object.entries(bags).map(([id, b]) => [id, Math.round(b.reduce((t, x) => t + x, 0) * 100) / 100]));
  const [picked, setPicked] = useState<Picked | null>(null);
  const [query, setQuery] = useState('');
  const [phone, setPhone] = useState('');
  const [method, setMethod] = useState<IntakeMethod | null>(null);
  const [amount, setAmount] = useState('');
  // A split: its GCash amount, and which amount the keypad types into.
  const [gcash, setGcash] = useState('');
  const [target, setTarget] = useState<SplitTarget>('gcash');
  // The next key replaces the amount instead of adding to it (after a quick amount or a change of step).
  const [fresh, setFresh] = useState(true);
  const [code, setCode] = useState('');
  const [checked, setChecked] = useState<{ for: string; result: VoucherCheck } | null>(null);
  const [pickupOn, setPickupOn] = useState('');
  const [note, setNote] = useState('');
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ field: Field; text: string } | null>(null);
  // Stays on until the saved screen replaces this one: the command's key is spent, so another tap would save a second order.
  const [saved, setSaved] = useState(false);
  const save = useCommand(place.placeOrder, { quiet: true });
  const { checkVoucher, navigate } = place;
  const work = useRef<HTMLElement>(null);
  const shownStep = useRef<Step>(step);

  // On a phone the step is under the tag, and Next is at the bottom of it: show the new step from its top.
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    if (window.innerWidth < 900) work.current?.scrollIntoView();
  }, [step]);

  const lines = Object.entries(qty).map(([serviceId, quantity]) => ({ serviceId, quantity }));
  const quote = priceOrder(services, brackets, lines);

  // The result counts only for the code, customer and amount it was checked against.
  const customerId = picked?.id ?? null;
  const voucherKey = code.trim() ? `${code.trim()}|${customerId}|${quote.total}` : '';
  useEffect(() => {
    if (!voucherKey) return;
    let stale = false;
    const settle = (result: VoucherCheck) => !stale && setChecked({ for: voucherKey, result });
    const t = setTimeout(
      () =>
        checkVoucher({ code, customerId, total: quote.total })
          .then(settle)
          .catch(() => settle({ ok: false, reason: 'Couldn’t check that code', detail: 'Check the connection and type it again.' })),
      300,
    );
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [voucherKey, code, customerId, quote.total, checkVoucher]);
  const voucher = voucherKey && checked?.for === voucherKey ? checked.result : null;
  const discount = voucher?.ok ? voucher.discount : 0;
  const total = roundUpPeso(quote.total - discount);
  const pay = previewPayment(amount, total);
  const split = previewSplit(gcash, amount, total);

  const errorFor = (field: Field) => (problem?.field === field ? problem.text : undefined);

  function toStep(to: Step) {
    setBack(STEPS.indexOf(to) < STEPS.indexOf(step));
    setStep(to);
  }

  function go(to: Step) {
    toStep(to);
    setFresh(true);
    setProblem(null);
  }

  function fail(field: Field, text: string) {
    setProblem({ field, text });
    if (field === 'voucher' || field === 'pickupOn') setExtrasOpen(true);
    else toStep(field === 'gcash' ? 'pay' : field);
  }

  function missing(at: Step) {
    if (at === 'load') {
      if (Number(typed) > 0) return `Tap a service to add the ${typed}${services.some((s) => s.unit === 'piece') ? '' : ' kg'}.`;
      if (quote.lines.length === 0) return 'Type the kilos, then tap a service.';
    }
    if (at === 'name' && !picked) return query.trim() ? 'Tap their name below, or add them as a new customer.' : 'Pick a customer or type a new name.';
    if (at === 'pay') {
      if (!method) return 'Choose Cash, GCash, Split or Pay on pickup.';
      if (method !== 'later' && !(method === 'split' ? split.cashValid : pay.valid)) return 'Enter an amount above ₱0, or tap Exact.';
    }
    return '';
  }

  function add(s: PriceableService) {
    const next = addToTag(qty[s.id] ?? 0, typed, s.unit);
    if (next === null) return fail('load', Number(typed) > 0 ? `Type a whole number of pieces for ${s.name}.` : `Type the ${s.unit === 'kg' ? 'kilos' : 'pieces'} first, then tap ${s.name}.`);
    setBags({ ...bags, [s.id]: [...(bags[s.id] ?? []), Math.round((next - (qty[s.id] ?? 0)) * 100) / 100] });
    setTyped('');
    setProblem(null);
  }

  function remove(serviceId: string) {
    const { [serviceId]: these = [], ...rest } = bags;
    setBags(these.length > 1 ? { ...rest, [serviceId]: these.slice(0, -1) } : rest);
  }

  function pick(next: Picked) {
    setPicked(next);
    setProblem(null);
    if (next.id === null) return;
    // A returning customer is one tap: pick and move on.
    setQuery('');
    setPhone('');
    go('pay');
  }

  function next() {
    const why = missing(step);
    if (why) return fail(step, why);
    go(STEPS[STEPS.indexOf(step) + 1]);
  }

  async function submit() {
    for (const at of STEPS) {
      const why = missing(at);
      if (why) return fail(at, why);
    }
    if (method === 'split' && split.gcashError) return fail('gcash', split.gcashError);
    if (voucherKey && !voucher?.ok) return setExtrasOpen(true);
    if (!picked || !method) return;
    setProblem(null);
    const r = await save.run({
      customer: picked.id === null ? { name: picked.name, phone } : { id: picked.id, phone },
      lines,
      pickupOn: pickupOn || null,
      instructions: note,
      payment: method === 'later' ? { method } : method === 'split' ? { method, gcash: split.gcash, offered: split.offered } : { method, offered: pay.offered },
      voucherCode: code,
    });
    if (r?.kind === 'error' && r.field) fail(fieldOf[r.field] ?? 'pay', [r.title, r.detail].filter(Boolean).join('. '));
    if (r?.kind === 'success') {
      setSaved(true);
      // Replace, so Back doesn't reopen a used form.
      navigate(place.savedHref(r.data), { replace: true });
    }
  }

  const dirty = !!(typed || lines.length || picked || query || code || pickupOn || note);
  const leave = (href: string) => (dirty && !saved ? setLeaving(href) : navigate(href));

  const day = days.find((d) => d.day === pickupOn)?.name.toLowerCase() ?? (pickupOn && shortDay(pickupOn));
  const extras = [voucher?.ok === false ? '' : code.trim(),day && `pickup ${day}`, note.trim() && 'note'].filter(Boolean).join(' · ');
  const checking = !!voucherKey && !voucher;
  const saveLabel = save.pending || saved ? 'Saving…' : checking ? 'Checking the voucher…' : `${method === 'later' ? 'Save unpaid' : 'Save order'}${quote.lines.length ? ` · ${peso(total)}` : ''}`;

  const atCounter = !!place.switchHref;
  return (
    <div className="flex min-h-[var(--counter-h,100dvh)] flex-col leading-[normal] wide:h-[var(--counter-h,100dvh)] wide:overflow-hidden">
      {atCounter ? (
        <IntakeBar person={person} onCancel={() => leave(place.home)} onSwitch={() => leave(place.switchHref!)} />
      ) : (
        <div className="flex flex-none items-center justify-between gap-3 pb-3">
          <h1 className={heading}>New order</h1>
          <button type="button" onClick={() => leave(place.home)} className={`${barButton} border-navy bg-white`}>
            Cancel
          </button>
        </div>
      )}
      <main
        className={`grid min-h-0 flex-1 gap-4 bg-aqua-100 px-4 pt-[18px] pb-5 wide:grid-cols-[340px_minmax(0,1fr)] wide:grid-rows-[minmax(0,1fr)] short:py-2.5 ${atCounter ? '' : 'rounded-3xl'}`}
      >
        <BagTag
          step={step}
          go={go}
          quote={quote}
          addOnLabel={addOnLabel}
          voucher={discount ? { code: code.trim(), discount } : null}
          total={total}
          customer={picked?.name ?? 'No customer yet'}
          payment={method ? methodNames[method] : 'Not chosen yet'}
          bags={bags}
          onRemove={remove}
        />
        <section
          ref={work}
          aria-label="Current step"
          className="flex min-h-0 min-w-0 flex-col gap-3.5 rounded-3xl border-2 border-navy bg-white p-[18px] short:gap-2.5 short:py-3"
        >
          <div key={step} className={`${back === null ? '' : back ? 'enter-back' : 'enter-next'} grid min-w-0 content-start gap-3 wide:-m-1 wide:min-h-0 wide:flex-1 wide:overflow-y-auto wide:p-1 short:gap-2`}>
            {step === 'load' && (
              <WeighStep
                services={services}
                brackets={brackets}
                qty={qty}
                typed={typed}
                hasVoucher={!!voucherKey}
                error={errorFor('load')}
                onKey={(key) => {
                  setTyped(pressKey(typed, key, 4));
                  setProblem(null);
                }}
                onAdd={add}
              />
            )}
            {step === 'name' && (
              <CustomerStep
                search={place.searchCustomers}
                recent={recent}
                query={query}
                onQuery={(text) => {
                  setQuery(text);
                  setPicked(null);
                  setProblem(null);
                }}
                picked={picked}
                onPick={pick}
                phone={phone}
                onPhone={setPhone}
                error={errorFor('name')}
              />
            )}
            {step === 'pay' && (
              <PaymentStep
                total={total}
                hasLoad={quote.lines.length > 0}
                method={method}
                amount={amount}
                gcash={gcash}
                target={target}
                error={errorFor('pay')}
                // A GCash amount above the total shows as it's typed; a missing one, once they try to save.
                gcashError={errorFor('gcash') ?? (split.gcash > total ? split.gcashError : undefined)}
                onMethod={(m) => {
                  setMethod(m);
                  setAmount('');
                  setGcash('');
                  setTarget('gcash');
                  setFresh(true);
                  setProblem(null);
                }}
                onAmount={(text) => {
                  setAmount(text);
                  setTarget('cash');
                  setFresh(true);
                  setProblem(null);
                }}
                onTarget={(t) => {
                  setTarget(t);
                  setFresh(true);
                }}
                onKey={(key) => {
                  const typing = method === 'split' && target === 'gcash' ? gcash : amount;
                  const next = pressKey(fresh && key !== 'del' ? '' : typing, key, 6);
                  if (method === 'split' && target === 'gcash') setGcash(next);
                  else setAmount(next);
                  setFresh(false);
                  setProblem(null);
                }}
              />
            )}
          </div>
          <div className="grid flex-none items-start gap-2.5 wide:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <button
              type="button"
              onClick={() => setExtrasOpen(true)}
              className={`${ring} grid min-h-[72px] w-full content-center rounded-2xl border-2 border-dashed border-line-strong bg-white px-3 py-2 text-left touch-manipulation`}
            >
              <b className="text-[15px] font-bold">Extras</b>
              <small className="text-[13px] text-ink-muted wrap-anywhere">{extras || 'Voucher, pickup date, note'}</small>
            </button>
            {step === 'pay' ? (
              <button type="button" onClick={submit} disabled={save.pending || saved || checking} className={primary}>
                {saveLabel}
              </button>
            ) : (
              <button type="button" onClick={next} className={primary}>
                {NEXT_LABEL[step]}
              </button>
            )}
          </div>
        </section>
      </main>

      {extrasOpen && (
        <ExtrasDialog
          code={code}
          onCode={(text) => {
            setCode(text);
            setProblem(null);
          }}
          voucher={voucher}
          hasLoad={quote.lines.length > 0}
          voucherError={errorFor('voucher')}
          pickupError={errorFor('pickupOn')}
          days={days}
          pickupOn={pickupOn}
          onPickup={setPickupOn}
          note={note}
          onNote={setNote}
          phoneFor={picked?.id && !picked.phone ? picked.name : null}
          phone={phone}
          onPhone={setPhone}
          onClose={() => setExtrasOpen(false)}
        />
      )}
      {leaving && <DiscardDialog onKeep={() => setLeaving(null)} onDiscard={() => navigate(leaving)} />}
    </div>
  );
}
