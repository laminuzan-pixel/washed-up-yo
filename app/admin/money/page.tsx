import Link from 'next/link';
import { Fragment } from 'react';
import { peso } from '@/domain/money';
import { manilaDay, manilaTime } from '@/domain/time';
import { personNames } from '@/modules/identity';
import { MOVE_LABEL, moneyMoves, type Move, type MoveKind } from '@/modules/ledger';
import { requireOwner } from '@/server/session';
import { Filters } from './money-client';
import { byDay, DatesForm, dayLabel, hrefWith, missingOrCount, MoneyPage, periodLinks, periodOf, plural, rangeLabel, s, signed, Total } from './money-ui';

const PATH = '/admin/money';
const KIND_DOT: Record<MoveKind, string> = {
  payment: s.k_payment,
  refund: s.k_refund,
  gcash_change: s.k_gcash_change,
  adjustment: s.k_adjustment,
  remittance: s.k_remittance,
  expense: s.k_expense,
  cash_advance: s.k_cash_advance,
  payroll_payout: s.k_payroll_payout,
  profit_payout: s.k_profit_payout,
};
const amtClass = (base: string, n: number) => `${base} ${s.amt} ${n > 0 ? s.in : s.out}`;

/** Every money movement as a statement, day by day: money in shown green, each day with its drawer and GCash net. */
export default async function LedgerPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; kind?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const period = periodOf(q, today);
  const kind = q.kind && q.kind in MOVE_LABEL ? (q.kind as MoveKind) : undefined;
  const [all, names, missing] = await Promise.all([moneyMoves(db, period), personNames(db), missingOrCount(db, today)]);
  const moves = (kind ? all.filter((m) => m.kind === kind) : all).reverse();
  const days = byDay(moves, (m) => m.day);

  const cur = { period: q.period, from: q.from, to: q.to, kind };
  const sum = (f: (m: Move) => number) => moves.reduce((t, m) => t + f(m), 0);
  const cashIn = sum((m) => Math.max(m.cash, 0));
  const cashOut = sum((m) => Math.min(m.cash, 0));
  const gIn = sum((m) => Math.max(m.gcash, 0));
  const gOut = sum((m) => Math.min(m.gcash, 0));
  const exportHref = `/admin/export?${new URLSearchParams({ report: 'ledger', from: period.from, to: period.to, ...(kind ? { kind } : {}) })}`;
  const owner = (m: Move) => {
    const name = m.ownerId ? names.get(`owner:${m.ownerId}`) : undefined;
    if (name && m.ownerDelta) return `${name} ${signed(m.ownerDelta)}`;
    if (name && m.kind === 'profit_payout') return `To ${name}`;
    return '';
  };

  const periods = periodLinks(PATH, cur, period.key);
  const kindKeys = [undefined, ...(Object.keys(MOVE_LABEL) as MoveKind[])];
  const kindLink = (k: MoveKind | undefined, label: string) => ({ label, href: hrefWith(PATH, cur, { kind: k }), on: kind === k });
  const tags = [
    ...(period.key !== 'this' ? [{ label: periods.find((p) => p.on)!.label, href: hrefWith(PATH, cur, { period: undefined, from: undefined, to: undefined }) }] : []),
    ...(kind ? [{ label: MOVE_LABEL[kind], href: hrefWith(PATH, cur, { kind: undefined }) }] : []),
  ];

  return (
    <MoneyPage current={PATH} sub={rangeLabel(period)} missing={missing}>
      <section className={s.card} aria-label="Ledger">
        <Filters
          title="Filter the ledger"
          sections={[
            { title: 'Period', options: periods },
            { title: 'Kind', options: kindKeys.map((k) => kindLink(k, k ? MOVE_LABEL[k] : 'Every kind')) },
          ]}
          tags={tags}
          idle="this month, every kind"
          show={`Show ${plural(moves.length, 'movement')}`}
          clearHref={PATH}
        >
          <a className={s.btn} href={exportHref}>
            Export to Excel
          </a>
        </Filters>
        <DatesForm path={PATH} period={period} keep={{ kind }} />

        <div className={s.totals}>
          <Total label="Drawer cash" value={signed(cashIn + cashOut) || peso(0)} valueClass={cashIn + cashOut > 0 ? s.in : undefined} note={`in ${peso(cashIn)} · out ${peso(-cashOut)}`} />
          <Total label="Shop GCash" value={signed(gIn + gOut) || peso(0)} valueClass={gIn + gOut > 0 ? s.in : undefined} note={`in ${peso(gIn)} · out ${peso(-gOut)}`} />
          <Total label="Movements" value={String(moves.length)} note={`over ${plural(days.length, 'day')}`} />
        </div>

        <div>
          <div className={`${s.thead} ${s.theadL}`} aria-hidden="true">
            <span>Time</span>
            <span>Kind</span>
            <span>What</span>
            <span className={s.r}>Drawer</span>
            <span className={s.r}>GCash</span>
            <span>Owner balance</span>
            <span>By</span>
          </div>
          {days.map((d) => (
            <Fragment key={d.day}>
              <div className={s.day}>
                {dayLabel(d.day)}
                <span>
                  Drawer {signed(d.rows.reduce((t, m) => t + m.cash, 0)) || peso(0)} · GCash {signed(d.rows.reduce((t, m) => t + m.gcash, 0)) || peso(0)}
                </span>
              </div>
              {d.rows.map((m, i) => (
                <div key={i} className={s.row}>
                  <span className={s.time}>{manilaTime(m.at)}</span>
                  <span className={s.kindCell}>
                    <span className={`${s.kind} ${KIND_DOT[m.kind]}`}>
                      <i />
                      {MOVE_LABEL[m.kind]}
                    </span>
                  </span>
                  <span className={s.what}>{m.link ? <Link href={m.link}>{m.description}</Link> : m.description}</span>
                  <span className={amtClass(s.cash, m.cash)}>{signed(m.cash)}</span>
                  <span className={amtClass(s.gcash, m.gcash)}>{signed(m.gcash)}</span>
                  <span className={s.own}>{owner(m)}</span>
                  <span className={s.by}>{names.get(m.by) ?? ''}</span>
                </div>
              ))}
            </Fragment>
          ))}
          {moves.length === 0 && <p className={s.empty}>{kind ? 'Nothing of that kind in this period.' : 'No money moved in this period.'}</p>}
        </div>
      </section>
    </MoneyPage>
  );
}
