// Reports while it loads: the Money tab (the default) for this month, charts as empty frames of their real size.
// Mirrors app/admin/reports/page.tsx.
import { manilaDay } from '@/domain/time';
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { periodOf } from '../money/money-ui';
import { TotalSkeleton } from '../settings/setup-ui';
import { BarChart, c, Card, LineChart, ReportsPage, s } from './report-ui';

const grid = ['', '', '', '', ''];
const x = ['\u00a0'];

function LegendSkeleton({ items }: { items: { color: string; label: string; dash?: boolean }[] }) {
  return (
    <div className={c.legend}>
      {items.map((l) => (
        <span key={l.label}>
          <i className={`${l.color} ${l.dash ? c.dash : ''}`} />
          {l.label} <PesoBone w={8} />
        </span>
      ))}
    </div>
  );
}

export default function ReportsLoading() {
  const period = periodOf({}, manilaDay(new Date()));
  return (
    <Loading label="reports">
      <ReportsPage
        tab="money"
        period={period}
        missing={0}
        headline={
          <section className={s.card}>
            <div className={s.totals}>
              <TotalSkeleton label="Net sales" value={8} note={22} peso />
              <TotalSkeleton label="Orders washed" value={3} note={20} />
            </div>
          </section>
        }
      >
        <section className={s.card}>
          <div className={`${s.totals} ${c.totals4}`}>
            <TotalSkeleton label="Gross sales" value={8} note={9} peso />
            <TotalSkeleton label="Voucher discounts" value={6} note={8} peso />
            <TotalSkeleton label="Net sales" value={8} note={16} peso />
            <TotalSkeleton label="Collected" value={8} note="includes payments on earlier orders" peso />
            <TotalSkeleton label="Unpaid" value={6} note={24} peso />
            <TotalSkeleton label="Expenses" value={8} note={22} peso />
            <TotalSkeleton label="Profit so far" value={8} note={24} note2={14} peso />
          </div>
        </section>

        <section className={s.card}>
          <p className={s.eyebrow}>On hand right now</p>
          <div className={s.totals}>
            <TotalSkeleton label="Drawer cash" value={8} note="expected in the drawer now" peso />
            <TotalSkeleton label={x[0]} value={8} note={20} peso />
            <TotalSkeleton label={x[0]} value={8} note={20} peso />
          </div>
        </section>

        <div className={c.grid2}>
          <Card id="sales-h" title="Net sales and expenses" note={<Bone w={18} />} wide>
            <LineChart label="Loading chart" grid={grid} lines={[]} x={x} />
            <LegendSkeleton
              items={[
                { color: c.c1, dash: true, label: 'Net sales' },
                { color: c.c3, dash: true, label: 'Expenses' },
              ]}
            />
          </Card>

          <Card id="profit-h" title="Profit by month" note="money collected − expenses − gross payroll">
            <BarChart label="Loading chart" grid={grid} small wide bars={[]} x={x} />
            <p className={s.hint}>
              <Bone w={36} />
            </p>
          </Card>

          <Card id="method-h" title="Cash and GCash collected" note={<Bone w={6} />}>
            <BarChart label="Loading chart" grid={grid} small bars={[]} x={x} />
            <LegendSkeleton
              items={[
                { color: c.c1, label: 'Cash' },
                { color: c.c2, label: 'GCash' },
              ]}
            />
          </Card>

          <Card id="exp-h" title="Expenses by group" note={<Bone w={18} />} wide>
            <div>
              {rows(2, () => (
                <div className={c.hrow}>
                  <b>
                    <Bone w={10} />
                  </b>
                  <b>
                    <PesoBone w={8} />
                  </b>
                  <span className={c.hbar} />
                  <ul className={c.cats}>
                    <li>
                      <Bone w={14} />
                      <span>
                        <PesoBone w={7} />
                      </span>
                    </li>
                  </ul>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </ReportsPage>
    </Loading>
  );
}
