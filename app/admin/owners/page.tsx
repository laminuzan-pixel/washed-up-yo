import Link from 'next/link';
import { Fragment } from 'react';
import { peso } from '@/domain/money';
import { manilaDay } from '@/domain/time';
import { listOwners } from '@/modules/identity';
import { MOVE_LABEL, moneyMoves } from '@/modules/ledger';
import { listAllocations, ownerBalances, ownerStatement } from '@/modules/owners';
import { requireOwner } from '@/server/session';
import { byDay, dayLabel, hrefWith, signed, Total } from '../money/money-ui';
import { monthName, o, OwnersPage, s } from './owners-ui';

const PATH = '/admin/owners';
const balText = (b: number) => (b > 0 ? `Shop owes ${peso(b)}` : b < 0 ? `Owes the shop ${peso(-b)}` : 'Even');

/** What the shop owes each owner, and this month's changes to it day by day with the balance after each. */
export default async function OwnersBalancesPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const moves = moneyMoves(db);
  const [balances, owners, statement, allocations] = await Promise.all([ownerBalances(db, undefined, moves), listOwners(db), ownerStatement(db, moves), listAllocations(db)]);
  const who = balances.find((b) => b.ownerId === q.who)?.ownerId;
  const monthStart = `${today.slice(0, 7)}-01`;
  const rows = statement.filter((r) => r.day >= monthStart && (!who || r.ownerId === who)).reverse();
  const shareOf = (id: string) => (owners.find((x) => x.id === id)?.profitShare ?? 0) / 100;

  const left = new Map<string, number>();
  const leftMonths = new Set<string>();
  for (const a of allocations.filter((a) => a.status === 'approved'))
    for (const sh of a.shares)
      if (sh.amount > sh.paid) {
        left.set(sh.name, (left.get(sh.name) ?? 0) + sh.amount - sh.paid);
        leftMonths.add(monthName(a.month, false));
      }
  const leftTotal = [...left.values()].reduce((n, v) => n + v, 0);

  return (
    <OwnersPage current={PATH} sub="What the shop owes each owner, day by day" drafts={allocations.filter((a) => a.status === 'draft').length}>
      <section className={s.card} aria-label="Owner balances">
        <div className={s.totals}>
          {balances.map((b) => (
            <Total
              key={b.ownerId}
              label={b.balance > 0 ? `Shop owes ${b.name}` : b.balance < 0 ? `${b.name} owes the shop` : `${b.name} and the shop`}
              value={b.balance ? peso(Math.abs(b.balance)) : 'Even'}
              note={`${b.holdsGcash ? 'Holds the shop GCash · ' : ''}${shareOf(b.ownerId)}% of profit`}
              warn={b.balance < 0}
            />
          ))}
          <Total label="Profit not paid yet" value={peso(leftTotal)} note={leftTotal ? `${[...left.keys()].join(' and ')}, from ${[...leftMonths].join(', ')}` : 'every approved month is paid'} />
        </div>

        {balances.length > 1 && (
          <div className={s.chips} role="group" aria-label="Show movements for">
            {[{ id: undefined as string | undefined, label: balances.length === 2 ? 'Both owners' : 'Every owner' }, ...balances.map((b) => ({ id: b.ownerId, label: b.name }))].map((c) => (
              <Link key={c.label} href={hrefWith(PATH, {}, { who: c.id })} replace scroll={false} className={s.chip} aria-pressed={who === c.id}>
                {c.label}
              </Link>
            ))}
          </div>
        )}

        <div>
          <div className={`${s.thead} ${o.theadB}`} aria-hidden="true">
            <span>Kind</span>
            <span>What</span>
            <span>Owner</span>
            <span className={s.r}>Change</span>
            <span className={s.r}>Balance after</span>
          </div>
          {byDay(rows, (r) => r.day).map((g) => {
            const by = new Map<string, number>();
            for (const r of g.rows) by.set(r.name, (by.get(r.name) ?? 0) + r.change);
            return (
              <Fragment key={g.day}>
                <div className={s.day}>
                  <span>{dayLabel(g.day)}</span>
                  <span>{[...by].map(([n, c]) => `${n} ${signed(c) || '₱0.00'}`).join(' · ')}</span>
                </div>
                {g.rows.map((r, i) => (
                  <div key={i} className={o.row}>
                    <span className={o.kind}>
                      <span className={`${s.kind} ${s[r.kind === 'gcash_in' ? 'k_payment' : `k_${r.kind}`]}`}>
                        <i />
                        {r.kind === 'gcash_in' ? 'GCash received' : MOVE_LABEL[r.kind]}
                      </span>
                    </span>
                    <span className={o.what}>{r.what}</span>
                    <span className={o.who}>{r.name}</span>
                    <span className={`${o.chg} ${s.amt}`}>{signed(r.change)}</span>
                    <span className={o.bal}>{balText(r.balance)}</span>
                  </div>
                ))}
              </Fragment>
            );
          })}
          {rows.length === 0 && <p className={s.empty}>No changes to {who ? 'this balance' : 'the balances'} this month.</p>}
        </div>
        <p className={s.hint}>
          A balance rises when an owner pays shop expenses, advances or payroll from their own pocket, and falls with remittances and with GCash payments that land in their GCash. Money
          that leaves the shop GCash raises the account holder’s balance back, a profit payout included; so does a payout kept from money they already took home. A profit payout in
          drawer cash leaves balances alone.
        </p>
      </section>
    </OwnersPage>
  );
}
