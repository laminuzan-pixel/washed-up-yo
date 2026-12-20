import Link from 'next/link';
import { Fragment } from 'react';
import { peso } from '@/domain/money';
import { manilaDay, shortDay } from '@/domain/time';
import { listOwners } from '@/modules/identity';
import { listInvestments } from '@/modules/investments';
import { listAllocations } from '@/modules/owners';
import { requireOwner } from '@/server/session';
import { hrefWith, Total } from '../../money/money-ui';
import { InvestmentForm } from '../owner-forms';
import { Dialog, monthName, o, OwnersPage, s } from '../owners-ui';

const PATH = '/admin/owners/investment';
const SUB = 'Money each owner put into the shop. A record only: it doesn’t change balances, profit or reports.';

/** Each owner's investments, newest month first, with the running total. A standalone record. */
export default async function OwnersInvestmentPage({ searchParams }: { searchParams: Promise<{ who?: string; do?: string; id?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const [owners, all, allocations] = await Promise.all([listOwners(db), listInvestments(db), listAllocations(db)]);
  const who = owners.some((x) => x.id === q.who) ? q.who : undefined;
  const total = all.at(-1)?.total ?? 0;
  const rows = (who ? all.filter((r) => r.ownerId === who) : all).toReversed();
  const months = [...new Set(rows.map((r) => r.day.slice(0, 7)))].map((m) => ({ month: m, rows: rows.filter((r) => r.day.startsWith(m)) }));
  const keep = { who };
  const editing = q.do === 'fix' ? all.find((r) => r.id === q.id) : undefined;
  const closeHref = hrefWith(PATH, keep);
  const pct = (n: number) => (total ? `${Math.round((n / total) * 1000) / 10}% of the total` : 'Nothing yet');

  return (
    <OwnersPage
      current={PATH}
      sub={SUB}
      drafts={allocations.filter((a) => a.status === 'draft').length}
      actions={
        <>
          <a href="/admin/export?report=investments" className={s.btn}>
            Export to Excel
          </a>
          <Link href={hrefWith(PATH, keep, { do: 'add' })} scroll={false} className={`${s.btn} ${s.primary}`}>
            Record an investment
          </Link>
        </>
      }
    >
      <section className={s.card} aria-label="Investments">
        <div className={s.totals}>
          <Total label="Invested in all" value={peso(total)} note={all.length ? `${all.length} ${all.length === 1 ? 'entry' : 'entries'} since ${shortDay(all[0].day)}, ${all[0].day.slice(0, 4)}` : 'No entries yet'} />
          {owners.map((x) => (
            <Total key={x.id} label={`${x.name} put in`} value={peso(all.filter((r) => r.ownerId === x.id).reduce((n, r) => n + r.amount, 0))} note={pct(all.filter((r) => r.ownerId === x.id).reduce((n, r) => n + r.amount, 0))} />
          ))}
        </div>
        <div className={s.chips}>
          <Link href={hrefWith(PATH, keep, { who: undefined })} className={s.chip} aria-pressed={!who}>
            Both owners
          </Link>
          {owners.map((x) => (
            <Link key={x.id} href={hrefWith(PATH, keep, { who: x.id })} className={s.chip} aria-pressed={who === x.id}>
              {x.name}
            </Link>
          ))}
        </div>
        <div>
          <div className={`${s.thead} ${o.theadI}`} aria-hidden="true">
            <span>Date</span>
            <span>What it was for</span>
            <span>Owner</span>
            <span className={s.r}>Amount</span>
            <span className={s.r}>Total after</span>
          </div>
          {months.map((g) => (
            <Fragment key={g.month}>
              <div className={s.day}>
                {monthName(g.month)}
                <span>+{peso(g.rows.reduce((n, r) => n + r.amount, 0))}</span>
              </div>
              {g.rows.map((r) => (
                <Link key={r.id} href={hrefWith(PATH, keep, { do: 'fix', id: r.id })} scroll={false} className={o.irow} aria-label={`Fix ${r.note}, ${r.name}, ${peso(r.amount)}`}>
                  <span className={o.iDay}>{shortDay(r.day)}</span>
                  <span className={o.what}>{r.note}</span>
                  <span className={o.iWho}>
                    {r.name}
                    <span className={o.iDayM}> · {shortDay(r.day)}</span>
                  </span>
                  <span className={`${o.chg} ${s.amt}`}>{peso(r.amount)}</span>
                  <span className={o.bal}>
                    <span className={o.iTotM}>Total </span>
                    {peso(r.total)}
                  </span>
                </Link>
              ))}
            </Fragment>
          ))}
          {rows.length === 0 && <p className={s.empty}>{who ? 'No investments from this owner yet.' : 'No investments recorded yet. Record the first one, like the starting capital.'}</p>}
        </div>
        <p className={s.hint}>
          Each entry is money an owner put into the shop, like starting capital or a new machine. Balances, profit, payouts and reports don’t use it. Tap an entry to fix it or remove it;
          every change is kept in the change history.
        </p>
      </section>
      {q.do === 'add' && (
        <Dialog title="Record an investment" closeHref={closeHref}>
          <InvestmentForm owners={owners} today={manilaDay(now)} closeHref={closeHref} />
        </Dialog>
      )}
      {editing && (
        <Dialog title="Fix an investment" closeHref={closeHref}>
          <InvestmentForm key={editing.id} owners={owners} entry={editing} today={manilaDay(now)} closeHref={closeHref} />
        </Dialog>
      )}
    </OwnersPage>
  );
}
