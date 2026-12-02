'use client';
// The customer directory: search as you type, filter chips, names grouped by first letter. Picking one opens their profile.
import Link from 'next/link';
import { useState } from 'react';
import { peso } from '@/domain/money';
import { Icon } from '@/ui/icons';
import { Avatar } from './avatar';

export type Person = { id: string; name: string; phone: string | null; meta: string; balance: number };

const chips = [
  { key: 'all', label: 'Everyone', test: () => true },
  { key: 'owes', label: 'Owe money', test: (p: Person) => p.balance > 0 },
  { key: 'nophone', label: 'No phone', test: (p: Person) => !p.phone },
] as const;
type Chip = (typeof chips)[number]['key'];

export function Directory({ people, selectedId, initialQuery }: { people: Person[]; selectedId?: string; initialQuery: string }) {
  const [q, setQ] = useState(initialQuery);
  const [show, setShow] = useState<Chip>('all');
  const words = q.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const test = chips.find((c) => c.key === show)!.test;
  const hits = people
    .filter(test)
    .filter((p) => !words || p.name.toLowerCase().includes(words) || (digits.length >= 3 && (p.phone ?? '').replace(/\D/g, '').includes(digits)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const groups: { letter: string; people: Person[] }[] = [];
  for (const p of hits) {
    const letter = p.name.charAt(0).toUpperCase();
    if (groups.at(-1)?.letter !== letter) groups.push({ letter, people: [] });
    groups.at(-1)!.people.push(p);
  }

  return (
    // contain:size on desktop: the list adds no height of its own, so it stretches to the profile's height and scrolls.
    <section aria-label="Customer list" className="flex min-w-0 flex-col gap-3 self-start rounded-2xl border border-line bg-white p-4 shadow-sm lg:self-stretch lg:[contain:size]">
      <label className="relative block">
        <span className="sr-only">Search customers</span>
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-muted" />
        <input
          type="search"
          autoComplete="off"
          placeholder="Name or phone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-11 w-full rounded-xl border border-line-strong bg-white pr-3 pl-[38px] text-base outline-none placeholder:text-ink-muted focus:shadow-[0_0_0_3px_#fff,0_0_0_6px_var(--color-soap)]"
        />
      </label>
      <div role="group" aria-label="Show customers" className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={show === c.key}
            onClick={() => setShow(c.key)}
            className={`min-h-10 rounded-full border-[1.5px] px-3.5 text-sm font-bold ${show === c.key ? 'border-navy bg-navy text-white' : 'border-line-strong bg-white hover:bg-soap-100'}`}
          >
            {c.label} · {people.filter(c.test).length}
          </button>
        ))}
      </div>
      <div className="-mx-2 max-h-[480px] min-h-0 overflow-y-auto px-2 lg:max-h-none lg:flex-1">
        {groups.map((g) => (
          <div key={g.letter}>
            <p className="sticky top-0 z-[1] bg-white px-2 pt-2 pb-1 text-xs font-bold tracking-[.06em] text-ink-muted">{g.letter}</p>
            {g.people.map((p) => {
              const on = p.id === selectedId;
              return (
                <Link
                  key={p.id}
                  href={`/admin/customers?c=${p.id}`}
                  scroll={false}
                  aria-current={on ? 'true' : undefined}
                  className={`grid min-h-14 grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl p-2 ${on ? 'bg-soap-100 shadow-[inset_0_0_0_2px_var(--color-soap)]' : 'hover:bg-surface'}`}
                >
                  <Avatar id={p.id} name={p.name} owes={p.balance > 0} className="row-span-2" />
                  <span className="truncate font-bold">{p.name}</span>
                  <span className="col-start-2 truncate text-[13px] text-ink-muted">{p.meta}</span>
                  <span className="col-start-3 row-span-2 row-start-1 text-sm font-bold text-warning tabular-nums">{p.balance > 0 ? peso(p.balance) : ''}</span>
                </Link>
              );
            })}
          </div>
        ))}
        {hits.length === 0 && <p className="my-4 text-ink-muted">{words ? `No customers match “${q.trim()}”.` : 'Nobody here right now.'}</p>}
      </div>
    </section>
  );
}
