// The Ledger while it loads: this month's statement layout with the figures greyed. Mirrors ./page.tsx.
import { manilaDay } from '@/domain/time';
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { FiltersSkeleton, MoneyPage, periodOf, rangeLabel, s } from './money-ui';

export default function LedgerLoading() {
  return (
    <Loading label="the ledger">
      <MoneyPage current="/admin/money" sub={rangeLabel(periodOf({}, manilaDay(new Date())))} missing={0}>
        <section className={s.card}>
          <FiltersSkeleton idle="this month, every kind">
            <span className={s.btn}>Export to Excel</span>
          </FiltersSkeleton>
          <div className={s.totals}>
            {['Drawer cash', 'Shop GCash', 'Movements'].map((label) => (
              <div key={label} className={s.total}>
                <p>{label}</p>
                <b>
                  <Bone w={7} />
                </b>
                {/* "in ₱… · out ₱…" wraps to two lines on a phone; two bones wrap the same way. */}
                <small>
                  {label === 'Movements' ? (
                    <Bone w={10} />
                  ) : (
                    <>
                      <PesoBone w={11} /> <PesoBone w={11} />
                    </>
                  )}
                </small>
              </div>
            ))}
          </div>
          <div>
            <div className={`${s.thead} ${s.theadL}`}>
              <span>Time</span>
              <span>Kind</span>
              <span>What</span>
              <span className={s.r}>Drawer</span>
              <span className={s.r}>GCash</span>
              <span>Owner balance</span>
              <span>By</span>
            </div>
            {rows(2, () => (
              <>
                <div className={s.day}>
                  {/* Not a span: .day span is the smaller figures. */}
                  <b>
                    <Bone w={10} />
                  </b>
                  <span>
                    <PesoBone w={18} /> <PesoBone w={16} />
                  </span>
                </div>
                {rows(5, () => (
                  <div className={s.row}>
                    <span className={s.time}>
                      <Bone w={7} />
                    </span>
                    <span className={s.kindCell}>
                      <span className={s.kind}>
                        <i />
                        <span>
                          <Bone w={7} />
                        </span>
                      </span>
                    </span>
                    <span className={s.what}>
                      <Bone w={24} />
                    </span>
                    <span className={`${s.cash} ${s.amt}`}>
                      <PesoBone w={8} />
                    </span>
                    <span className={`${s.gcash} ${s.amt}`} />
                    <span className={s.own} />
                    <span className={s.by}>
                      <Bone w={5} />
                    </span>
                  </div>
                ))}
              </>
            ))}
          </div>
        </section>
      </MoneyPage>
    </Loading>
  );
}
