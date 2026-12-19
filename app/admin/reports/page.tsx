import Link from 'next/link';
import { orderNumber } from '@/domain/pricing';
import { minus, peso } from '@/domain/money';
import { manilaDay, monthName, shortDay } from '@/domain/time';
import { drawerFor } from '@/modules/cash';
import { listExpenses } from '@/modules/expenses';
import { ownerBalances } from '@/modules/owners';
import { grossPayroll } from '@/modules/payroll';
import {
  bucketFor,
  bucketsIn,
  cashVsGcash,
  customerMix,
  expenseBreakdown,
  kilosAndMix,
  missingOr,
  orderPatterns,
  ordersWashed,
  ownerBalanceTrend,
  payrollShare,
  profitByMonth,
  salesSummary,
  salesVsExpenses,
  unpaidAging,
  unpaidIn,
  voucherReport,
  type Range,
} from '@/modules/reports';
import { requireOwner } from '@/server/session';
import { Total, periodOf, rangeLabel, type Period } from '../money/money-ui';
import u from '../settings/setup.module.css';
import {
  BarChart,
  bucketLabel,
  c,
  Card,
  change,
  fourMonthsTo,
  gridOf,
  HRow,
  Legend,
  linePoints,
  LineChart,
  niceMax,
  pct,
  pesoK,
  previous,
  ReportsPage,
  running,
  s,
  sparseLabels,
  t,
  TABS,
  type Tab,
} from './report-ui';

type Db = Awaited<ReturnType<typeof requireOwner>>['db'];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const signedPeso = (n: number) => (n < 0 ? minus(-n) : peso(n));
const count = (v: number) => String(Math.round(v));
const kgText = (n: number) => `${n.toLocaleString('en-PH', { maximumFractionDigits: 2 })} kg`;

/** Month bars' labels: "Aug", and "Nov so far" for a month still running. */
const monthBar = (month: string, today: string) => `${monthName(month, false).slice(0, 3)}${month === today.slice(0, 7) ? ' so far' : ''}`;

export default async function Reports({ searchParams }: { searchParams: Promise<{ tab?: string; period?: string; from?: string; to?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const tab: Tab = TABS.some(([k]) => k === q.tab) ? (q.tab as Tab) : 'money';
  const period = periodOf(q, today);
  const r = { from: period.from, to: period.to };
  const [missing, sales, washed] = await Promise.all([missingOr(db, r), salesSummary(db, r), ordersWashed(db, r, bucketFor(r))]);
  const args = { db, r, period, today, now, missing };
  const headline = (
    <section className={s.card} aria-label="Headline numbers this period">
      <div className={s.totals}>
        <Total label="Net sales" value={peso(sales.net)} note={`${plural(sales.orders, 'order')} taken in, after vouchers`} />
        <Total label="Orders washed" value={String(washed.orders)} note={`${kgText(washed.kg)} moved to Ready`} />
      </div>
    </section>
  );
  return (
    <ReportsPage tab={tab} period={period} missing={missing.length} headline={headline}>
      {tab === 'money' && <Money {...args} />}
      {tab === 'operations' && <Operations {...args} />}
      {tab === 'people' && <People {...args} />}
    </ReportsPage>
  );
}

type P = { db: Db; r: Range; period: Period; today: string; now: Date; missing: Awaited<ReturnType<typeof missingOr>> };

async function Money({ db, r, period, today, now, missing }: P) {
  const b = bucketFor(r);
  const prev = previous(r);
  const [sales, prevSales, vouchers, exp, expenses, payroll, trend, months, methods, unpaid, drawer, owners] = await Promise.all([
    salesSummary(db, r),
    salesSummary(db, prev),
    voucherReport(db, r),
    expenseBreakdown(db, r),
    listExpenses(db, r),
    grossPayroll(db, r),
    salesVsExpenses(db, r, b),
    profitByMonth(db, fourMonthsTo(r.to)),
    cashVsGcash(db, r, b),
    unpaidIn(db, r),
    drawerFor(db, now),
    ownerBalances(db),
  ]);
  const net = running(trend.map((x) => x.net));
  const spent = running(trend.map((x) => x.expenses));
  const lineMax = niceMax(Math.max(net.at(-1) ?? 0, spent.at(-1) ?? 0));
  const profitMax = niceMax(Math.max(...months.map((m) => m.profit)));
  const methodMax = niceMax(Math.max(...methods.map((m) => m.cash + m.gcash)));
  const cash = methods.reduce((n, m) => n + m.cash, 0);
  const gcash = methods.reduce((n, m) => n + m.gcash, 0);
  // The same basis as the owners' profit split: money actually collected, not sales.
  const profit = cash + gcash - exp.total - payroll;
  const groupMax = Math.max(...exp.groups.map((g) => g.amount));
  const running_ = months.at(-1)?.month === today.slice(0, 7);
  const days = rangeLabel(period).replace(/, \d{4}$/, '');

  return (
    <>
      <section className={s.card} aria-label="Money this period">
        <div className={`${s.totals} ${c.totals4}`}>
          <Total label="Gross sales" value={peso(sales.gross)} note={plural(sales.orders, 'order')} />
          <Total label="Voucher discounts" value={minus(sales.discounts)} note={plural(vouchers.withVoucher.orders, 'order')} />
          <Total label="Net sales" value={peso(sales.net)} note={change(sales.net, prevSales.net, prev)} />
          <Total label="Collected" value={peso(cash + gcash)} note="includes payments on earlier orders" />
          <Total label="Unpaid" value={peso(unpaid.amount)} note={`still owed on ${plural(unpaid.orders, 'order')} from these dates`} warn={unpaid.amount > 0} />
          <Total label="Expenses" value={peso(exp.total)} note={`${plural(expenses.length, 'expense')}, ${missing.length} missing an OR`} />
          <Total label={r.to === today ? 'Profit so far' : 'Profit'} value={signedPeso(profit)} note={`collected, less expenses and ${peso(payroll)} payroll`} warn={profit < 0} />
        </div>
      </section>

      <section className={s.card} aria-label="On hand right now">
        <p className={s.eyebrow}>On hand right now</p>
        <div className={s.totals}>
          <Total label="Drawer cash" value={peso(drawer.expected)} note="expected in the drawer now" />
          {owners.map((o) => (
            <Total key={o.ownerId} label={o.name} value={peso(Math.abs(o.balance))} note={o.text} />
          ))}
        </div>
      </section>

      <div className={c.grid2}>
        <Card id="sales-h" title="Net sales and expenses" note={`running total, ${days}`} wide>
          <LineChart
            label={`Running totals for ${days}: net sales reach ${peso(net.at(-1) ?? 0)}, expenses ${peso(spent.at(-1) ?? 0)}.`}
            grid={gridOf(lineMax, pesoK)}
            lines={[
              { points: linePoints(spent, 0, lineMax), color: '#eb6834' },
              { points: linePoints(net, 0, lineMax), color: '#1670d8' },
            ]}
            x={sparseLabels(trend.map((x) => x.bucket))}
          />
          <Legend
            items={[
              { color: c.c1, dash: true, label: `Net sales ${peso(sales.net)}` },
              { color: c.c3, dash: true, label: `Expenses ${peso(exp.total)}` },
            ]}
          />
        </Card>

        <Card id="profit-h" title="Profit by month" note="money collected − expenses − gross payroll">
          <BarChart
            label={`Profit by month: ${months.map((m) => `${monthName(m.month)} ${signedPeso(m.profit)}`).join(', ')}.`}
            grid={gridOf(profitMax, pesoK)}
            small
            wide
            bars={months.map((m, i) => ({ label: monthBar(m.month, today), h: pct(Math.max(0, m.profit), profitMax), value: pesoK(m.profit), soft: running_ && i === months.length - 1 }))}
          />
          {running_ && <p className={s.hint}>{monthName(today.slice(0, 7), false)} is still running; it fills in as the month goes.</p>}
        </Card>

        <Card id="method-h" title="Cash and GCash collected" note={b === 'day' ? 'by day' : 'by month'}>
          <BarChart
            label={`Collected ${b === 'day' ? 'by day' : 'by month'}, cash and GCash. Cash ${peso(cash)}, GCash ${peso(gcash)}.`}
            grid={gridOf(methodMax, pesoK)}
            small
            bars={methods.map((m) => ({ label: m.bucket, h: pct(m.cash, methodMax), h2: pct(m.gcash, methodMax), title: `${bucketLabel(m.bucket)}: cash ${peso(m.cash)}, GCash ${peso(m.gcash)}` }))}
            x={sparseLabels(methods.map((m) => m.bucket))}
          />
          <Legend
            items={[
              { color: c.c1, label: `Cash ${peso(cash)}` },
              { color: c.c2, label: `GCash ${peso(gcash)}` },
            ]}
          />
        </Card>

        <Card id="exp-h" title="Expenses by group" note={`${peso(exp.total)} in ${plural(expenses.length, 'expense')}`} wide>
          <div>
            {exp.groups.map((g) => (
              <HRow key={g.group} name={g.group} value={peso(g.amount)} width={pct(g.amount, groupMax)} color={c.c3}>
                {g.categories.map((x) => (
                  <li key={x.name}>
                    <span>{x.name}</span>
                    <span>{peso(x.amount)}</span>
                  </li>
                ))}
              </HRow>
            ))}
            {exp.groups.length === 0 && <p className={s.empty}>No expenses in this period.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}

async function Operations({ db, r, now }: P) {
  const b = bucketFor(r);
  const prev = previous(r);
  const [kilos, prevKilos, patterns, prevPatterns, customers, aging, washed] = await Promise.all([
    kilosAndMix(db, r, b),
    kilosAndMix(db, prev, bucketFor(prev)),
    orderPatterns(db, r),
    orderPatterns(db, prev),
    customerMix(db, r, b, 5),
    unpaidAging(db, now),
    ordersWashed(db, r, b),
  ]);
  const kgOf = (k: typeof kilos) => Math.round(k.rows.reduce((n, x) => n + x.kg * 100, 0)) / 100;
  const kg = kgOf(kilos);
  const pieces = kilos.rows.reduce((n, x) => n + x.pieces, 0);
  const services = kilos.services.map((name) => ({ name, kg: Math.round(kilos.rows.reduce((n, x) => n + (x[name] ?? 0) * 100, 0)) / 100 })).sort((a, b2) => b2.kg - a.kg);
  const kgMax = Math.max(...services.map((x) => x.kg), 0);
  const weekMax = niceMax(Math.max(...patterns.byWeekday.map((w) => w.orders)));
  const hourMax = niceMax(Math.max(...patterns.byHour.map((h) => h.orders)));
  const busiest = patterns.byHour.reduce((a, h) => (h.orders > a.orders ? h : a), patterns.byHour[0]);
  const ageMax = Math.max(...aging.bands.map((x) => x.amount));
  const washedMax = niceMax(Math.max(...washed.rows.map((x) => x.orders)));
  const per = b === 'day' ? 'by day' : 'by month';

  return (
    <>
      <section className={s.card} aria-label="Operations this period">
        <div className={s.totals}>
          <Total label="Kilos taken in" value={kgText(kg)} note={change(kg, kgOf(prevKilos), prev)} />
          <Total label="Orders washed" value={String(washed.orders)} note={`${kgText(washed.kg)} moved to Ready`} />
          <Total label="Orders" value={String(patterns.orders)} note={change(patterns.orders, prevPatterns.orders, prev)} />
          <Total label="Average order" value={peso(patterns.averageOrderValue)} note="net sales ÷ orders" />
          <Total label="Customers" value={String(customers.totals.customers)} note={`${customers.totals.new} new, ${customers.totals.returning} came back`} />
          <Total label="Unpaid today" value={peso(aging.total)} note={plural(aging.orders.length, 'order')} warn={aging.total > 0} />
        </div>
      </section>

      <div className={c.grid2}>
        <Card id="kilos-h" title="Kilos by service" note={`${kgText(kg)} in all`}>
          <div>
            {services.map((x) => (
              <HRow key={x.name} name={x.name} value={kgText(x.kg)} width={pct(x.kg, kgMax || 1)} color={c.c1} />
            ))}
            {services.length === 0 && <p className={s.empty}>No kilos in this period.</p>}
          </div>
          <p className={s.hint}>Pieces are counted apart: {plural(pieces, 'piece')} this period.</p>
        </Card>

        <Card id="week-h" title="Orders by day of the week">
          <BarChart
            label={`Orders by weekday: ${patterns.byWeekday.map((w) => `${w.label} ${w.orders}`).join(', ')}.`}
            grid={gridOf(weekMax, count)}
            small
            even
            bars={patterns.byWeekday.map((w) => ({ label: w.label, h: pct(w.orders, weekMax), value: String(w.orders) }))}
          />
        </Card>

        <Card id="washed-h" title={`Orders washed ${per}`} note={`${plural(washed.orders, 'order')}, ${kgText(washed.kg)}`} wide>
          <BarChart
            label={`Orders washed ${per}: ${washed.rows.map((x) => `${bucketLabel(x.bucket)} ${x.orders}`).join(', ')}.`}
            grid={gridOf(washedMax, count)}
            small
            bars={washed.rows.map((x) => ({ label: x.bucket, h: pct(x.orders, washedMax), title: `${bucketLabel(x.bucket)}: ${plural(x.orders, 'order')}, ${kgText(x.kg)}` }))}
            x={sparseLabels(washed.rows.map((x) => x.bucket))}
          />
          <p className={s.hint}>Counted on the day an order was moved to Ready.</p>
        </Card>

        <Card id="hours-h" title="Orders by hour taken" note={busiest?.orders ? `busiest at ${busiest.label.replace(/(am|pm)$/, ' $1').toUpperCase()}` : undefined} wide>
          <BarChart
            label={`Orders by hour: ${patterns.byHour.map((h) => `${h.label} ${h.orders}`).join(', ')}.`}
            grid={gridOf(hourMax, count)}
            small
            even
            bars={patterns.byHour.map((h) => ({ label: h.label, h: pct(h.orders, hourMax), value: String(h.orders) }))}
          />
        </Card>

        <Card id="top-h" title="Top customers" note="by net sales">
          <div>
            {customers.top.map((x) => (
              <div key={x.customerId} className={c.lrow}>
                <span>
                  <Link href={`/admin/customers/${x.customerId}`} className={`${s.link} ${c.name}`}>
                    {x.name}
                  </Link>
                  <small>{plural(x.orders, 'order')}</small>
                </span>
                <b>{peso(x.net)}</b>
              </div>
            ))}
            {customers.top.length === 0 && <p className={s.empty}>No orders in this period.</p>}
          </div>
        </Card>

        <Card id="unpaid-h" title="Unpaid by age" note="owed today, from the order date">
          <div>
            {aging.bands.map((x, i) => (
              <HRow key={x.label} name={x.label} value={peso(x.amount)} width={pct(x.amount, ageMax || 1)} color={c.c3} valueClass={i === 2 && x.amount > 0 ? t.warn : undefined}>
                <li>
                  <span>{plural(x.orders, 'order')}</span>
                </li>
              </HRow>
            ))}
          </div>
          {/* Oldest first, so the ones to chase are on top; old balances from the workbook included. */}
          <div className="mt-3 grid gap-1.5 text-sm">
            {aging.orders.slice(0, 8).map((x) => (
              <p key={x.number} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  <Link href={`/admin/customers/${x.customerId}`} className={s.link}>
                    {x.name}
                  </Link>{' '}
                  <small className="text-ink-muted">
                    {orderNumber(x.number)} · {plural(x.age, 'day')}
                  </small>
                </span>
                <b className="whitespace-nowrap">{peso(x.due)}</b>
              </p>
            ))}
            {aging.orders.length > 8 && <small className="text-ink-muted">{plural(aging.orders.length - 8, 'more order')} in the Excel export.</small>}
          </div>
        </Card>
      </div>
    </>
  );
}

async function People({ db, r, today, missing }: P) {
  const b = bucketFor(r);
  const [share, balances, vouchers, payroll, sales] = await Promise.all([payrollShare(db, fourMonthsTo(r.to)), ownerBalanceTrend(db, r, b), voucherReport(db, r), grossPayroll(db, r), salesSummary(db, r)]);
  const shareMax = niceMax(Math.max(...share.map((m) => m.share ?? 0), 10));
  const running_ = share.at(-1)?.month === today.slice(0, 7);
  const lastFull = share.at(running_ ? -2 : -1);
  const all = balances.rows.flatMap((row) => balances.owners.map((o) => row[o]));
  const balMax = niceMax(Math.max(...all.map(Math.abs), 1));
  const colors = ['#1670d8', '#eb6834', '#1baf7a', '#6250d6'];
  const legend = [c.c1, c.c3, '', ''];
  const buckets = bucketsIn(r, b);
  const missingTotal = missing.reduce((n, e) => n + e.amount, 0);
  const paidBy = (name: string) => (name === 'Shop cash' ? 'paid from the drawer' : name === 'Shop GCash' ? 'paid from the shop GCash' : `paid by ${name}`);

  return (
    <>
      <section className={s.card} aria-label="Payroll, owners and vouchers this period">
        <div className={s.totals}>
          <Total label="Gross payroll" value={peso(payroll)} note="approved payrolls starting in this period" />
          <Total label="Payroll ÷ net sales" value={sales.net > 0 ? `${Math.round((payroll / sales.net) * 100)}%` : '—'} note={lastFull?.share != null ? `${Math.round(lastFull.share)}% in ${monthName(lastFull.month, false)}` : 'no month to compare'} />
          <Total label="Vouchers given" value={peso(vouchers.given)} note={plural(vouchers.withVoucher.orders, 'order')} />
          <Total label="Missing an OR" value={String(missing.length)} note={`${peso(missingTotal)} in expenses`} warn={missing.length > 0} />
        </div>
      </section>

      <div className={c.grid2}>
        <Card id="share-h" title="Payroll ÷ net sales" note="by month">
          <BarChart
            label={`Payroll as a share of net sales: ${share.map((m) => `${monthName(m.month)} ${m.share ?? '—'}%`).join(', ')}.`}
            grid={gridOf(shareMax, (v) => `${Math.round(v)}%`)}
            small
            wide
            bars={share.map((m, i) => ({ label: monthBar(m.month, today), h: pct(m.share ?? 0, shareMax), value: m.share == null ? '—' : `${Math.round(m.share)}%`, soft: running_ && i === share.length - 1 }))}
          />
          {running_ && (
            <p className={s.hint}>
              {monthName(today.slice(0, 7), false)} so far: {peso(share.at(-1)!.payroll)} of {peso(share.at(-1)!.net)}; the rest of the month’s payroll is still to come.
            </p>
          )}
        </Card>

        <Card id="bal-h" title="Owner balances" note="above zero: the shop owes them">
          <LineChart
            label={`Owner balances by ${b}: ${balances.owners.map((o) => `${o} ends at ${signedPeso(balances.rows.at(-1)?.[o] ?? 0)}`).join(', ')}.`}
            grid={[balMax, balMax / 2, 0, -balMax / 2, -balMax].map(pesoK)}
            lines={balances.owners
              .map((o, i) => ({ points: linePoints(balances.rows.map((row) => row[o]), -balMax, balMax, true), color: colors[i % colors.length] }))
              .reverse()}
            x={sparseLabels(buckets)}
            small
          />
          <Legend items={balances.owners.map((o, i) => ({ color: legend[i] || c.c1, dash: true, label: `${o} ${signedPeso(balances.rows.at(-1)?.[o] ?? 0)}` }))} />
        </Card>

        <Card id="vouch-h" title="Vouchers" note={`${peso(vouchers.given)} given on ${plural(vouchers.withVoucher.orders, 'order')}`}>
          <div>
            {vouchers.vouchers.map((v) => (
              <div key={v.code} className={c.lrow}>
                <span>
                  <span className={u.code}>{v.code}</span>
                  <small>{plural(v.uses, 'use')}</small>
                </span>
                <b>{peso(v.given)}</b>
              </div>
            ))}
            {vouchers.vouchers.length === 0 && <p className={s.empty}>No vouchers used in this period.</p>}
          </div>
          <p className={s.hint}>
            Orders with a voucher averaged {peso(vouchers.withVoucher.average)}; without, {peso(vouchers.withoutVoucher.average)}.
          </p>
        </Card>

        <Card id="or-h" title="Missing an OR or invoice no." note="BIR needs one for every expense">
          <div>
            {missing.map((e) => (
              <div key={e.id} className={c.lrow}>
                <span>
                  {e.description} · {peso(e.amount)}
                  <small>
                    {shortDay(e.businessDay)} · {paidBy(e.paidByName)}
                  </small>
                </span>
                <Link href={`/admin/expenses?edit=${e.id}&from=${e.businessDay}&to=${e.businessDay}`} className={s.link}>
                  Add OR no.
                </Link>
              </div>
            ))}
            {missing.length === 0 && <p className={s.empty}>Every expense in this period has an OR or invoice no.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
