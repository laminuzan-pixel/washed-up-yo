// Investments while they load: the page's own layout and column names, the figures greyed.
// Mirrors app/admin/owners/investment/page.tsx.
import { Bone, Loading, rows } from '@/ui/skeleton';
import { TotalSkeleton } from '../../staff/staff-skeleton';
import { o, OwnersPage, s } from '../owners-ui';

export default function InvestmentLoading() {
  return (
    <Loading label="Investments">
      <OwnersPage current="/admin/owners/investment" sub="Money each owner put into the shop. A record only: it doesn’t change balances, profit or reports." drafts={0}>
        <section className={s.card}>
          <div className={s.totals}>
            <TotalSkeleton label="Invested in all" value={8} note={14} />
            <TotalSkeleton value={8} note={10} />
            <TotalSkeleton value={8} note={10} />
          </div>
          <div className={s.chips}>
            <span className={s.chip} aria-pressed="true">
              Both owners
            </span>
            {rows(2, () => (
              <span className={s.chip}>
                <Bone w={4} />
              </span>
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
            {rows(2, (m) => (
              <>
                <div className={s.day}>
                  <Bone w={10} />
                  <span>
                    <Bone w={8} />
                  </span>
                </div>
                {rows(m + 1, () => (
                  <div className={o.irow}>
                    <span className={o.iDay}>
                      <Bone w={5} />
                    </span>
                    <span className={o.what}>
                      <Bone w={14} />
                    </span>
                    <span className={o.iWho}>
                      <Bone w={8} />
                    </span>
                    <span className={`${o.chg} ${s.amt}`}>
                      <Bone w={8} />
                    </span>
                    <span className={o.bal}>
                      <Bone w={10} />
                    </span>
                  </div>
                ))}
              </>
            ))}
          </div>
        </section>
      </OwnersPage>
    </Loading>
  );
}
