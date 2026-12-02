// Expenses while they load: this month's statement layout with the figures greyed. Mirrors ./page.tsx.
import { manilaDay } from '@/domain/time';
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { FiltersSkeleton, MoneyPage, periodOf, rangeLabel, s } from '../money/money-ui';

const totals = [
  ['Spent', false],
  ['From the shop', false],
  ['Owners paid personally', false],
  ['Missing an OR', true],
] as const;

export default function ExpensesLoading() {
  return (
    <Loading label="expenses">
      <MoneyPage current="/admin/expenses" sub={rangeLabel(periodOf({}, manilaDay(new Date())))} missing={0}>
        <section className={s.card}>
          <FiltersSkeleton idle="this month, every expense">
            <span className={`${s.btn} ${s.primary}`}>Record an expense</span>
            <span className={s.btn}>Export to Excel</span>
          </FiltersSkeleton>
          <div className={s.totals}>
            {totals.map(([label, warn]) => (
              <div key={label} className={`${s.total} ${warn ? s.totalWarn : ''}`}>
                <p>{label}</p>
                <b>
                  <Bone w={7} />
                </b>
                <small>
                  <Bone w={12} />
                </small>
              </div>
            ))}
          </div>
          <div>
            <div className={`${s.thead} ${s.theadE}`}>
              <span>What</span>
              <span>Category</span>
              <span>Paid from</span>
              <span>OR / Invoice</span>
              <span className={s.r}>Amount</span>
              <span />
            </div>
            {rows(2, () => (
              <>
                <div className={s.day}>
                  {/* Not a span: .day span is the smaller figures. */}
                  <b>
                    <Bone w={10} />
                  </b>
                  <span>
                    <PesoBone w={7} />
                  </span>
                </div>
                {rows(3, () => (
                  <div className={s.erow}>
                    <span className={s.eWhat}>
                      <Bone w={14} />
                      <small>
                        <Bone w={8} />
                      </small>
                    </span>
                    <span className={s.eCat}>
                      <Bone w={10} />
                      <small>
                        <Bone w={8} />
                      </small>
                    </span>
                    <span className={s.ePaid}>
                      <Bone w={9} />
                    </span>
                    <span className={s.eOr}>
                      <Bone w={8} />
                    </span>
                    <span className={`${s.eAmt} ${s.amt}`}>
                      <PesoBone w={7} />
                    </span>
                    <span className={`${s.eEdit} ${s.link}`}>Edit</span>
                  </div>
                ))}
              </>
            ))}
            <div className={s.foot}>
              <span>
                <Bone w={10} />
              </span>
              <span className={s.amt}>
                <PesoBone w={8} />
              </span>
            </div>
          </div>
        </section>
      </MoneyPage>
    </Loading>
  );
}
