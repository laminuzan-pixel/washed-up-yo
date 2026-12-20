'use client';
// Step 2: whose bag it is. A new customer is only ever made by an explicit tap, after the search has answered.
import { useEffect, useState } from 'react';
import { peso } from '@/domain/money';
import type { CustomerSummary } from '@/modules/customers';
import { field, heading, input, label, Problem, ring } from './intake-ui';

export type Picked = CustomerSummary | { id: null; name: string };

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');

export function CustomerStep({
  search,
  recent,
  query,
  onQuery,
  picked,
  onPick,
  phone,
  onPhone,
  error,
}: {
  /** The counter searches the tablet's copy; the dashboard, the shop's records. */
  search: (query: string) => Promise<CustomerSummary[]>;
  recent: CustomerSummary[];
  query: string;
  onQuery: (query: string) => void;
  picked: Picked | null;
  onPick: (picked: Picked) => void;
  phone: string;
  onPhone: (phone: string) => void;
  error?: string;
}) {
  const name = clean(query);
  const [found, setFound] = useState<{ for: string; customers: CustomerSummary[]; failed?: boolean }>({ for: '', customers: [] });

  useEffect(() => {
    if (!name) return;
    let stale = false;
    const t = setTimeout(
      () =>
        search(name)
          .then((customers) => !stale && setFound({ for: name, customers }))
          .catch(() => !stale && setFound({ for: name, customers: [], failed: true })),
      250,
    );
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [name, search]);

  const answered = found.for === name;
  let shown = name ? found.customers : recent;
  if (!name && picked?.id && !recent.some((c) => c.id === picked.id)) shown = [picked, ...recent.slice(0, 7)];
  // Only digits means they searched by phone; that can't become someone's name.
  const onlyDigits = /^[\d\s+()-]+$/.test(name);
  const canAdd = !!name && answered && !onlyDigits;
  const sameName = found.customers.some((c) => clean(c.name).toLowerCase() === name.toLowerCase());
  const isNew = picked?.id === null;

  const title = !name
    ? 'Recent customers'
    : !answered
      ? 'Searching…'
      : found.failed
        ? 'Couldn’t search. They may already be on file'
        : shown.length
          ? 'Is it one of them?'
          : onlyDigits
            ? 'No one with that number. Type their name to add them'
            : 'No one by that name yet';

  const tile = `${ring} grid min-h-[88px] min-w-0 content-center gap-0.5 rounded-2xl border-2 px-3.5 py-2.5 text-left touch-manipulation wide:min-h-24 short:min-h-[88px]`;
  const tileOn = 'border-soap bg-soap-100 shadow-[inset_0_0_0_2px_var(--color-soap)]';

  return (
    <>
      <h2 className={heading}>Whose bag is it?</h2>
      <div className="grid content-start gap-3 short:gap-2">
        <label className={field}>
          Name or phone
          <input
            type="search"
            autoComplete="off"
            placeholder="Search or type a new name"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            aria-invalid={!!error}
            className={`${input} px-4 text-[21px]`}
          />
        </label>
        <Problem text={error} />
        <p role="status" className={label}>
          {title}
        </p>
        <div className="grid grid-cols-2 gap-3 wide:grid-cols-3">
          {shown.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={picked?.id === c.id}
              onClick={() => onPick(c)}
              className={`${tile} ${picked?.id === c.id ? tileOn : 'border-navy bg-white shadow-sticker-sm'}`}
            >
              <b className="text-[19px] leading-[22px] font-bold wrap-anywhere">{c.name}</b>
              <small className="text-[13px] whitespace-nowrap text-ink-muted tabular-nums">{c.phone || 'No phone'}</small>
              {c.owes > 0 && <small className="text-[13px] font-bold whitespace-nowrap text-warning tabular-nums">Owes {peso(c.owes)}</small>}
            </button>
          ))}
          {canAdd && (
            <button
              type="button"
              aria-pressed={isNew}
              onClick={() => onPick({ id: null, name })}
              className={`${tile} border-dashed ${isNew ? tileOn : 'border-navy bg-aqua-100'}`}
            >
              <b className="text-[19px] leading-[22px] font-bold wrap-anywhere">Add “{name}”</b>
              <small className="text-[13px] text-ink-muted">{sameName ? 'A different person with the same name' : 'New customer'}</small>
            </button>
          )}
        </div>
        {isNew && (
          <label className={field}>
            Phone (optional)
            <input type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => onPhone(e.target.value)} className={`${input} px-4 text-[21px]`} />
          </label>
        )}
      </div>
    </>
  );
}
