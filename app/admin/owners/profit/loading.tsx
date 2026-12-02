// Profit while it loads: the months table and the shares card in their own layout, the figures greyed.
// Mirrors app/admin/owners/profit/page.tsx.
import { Block, Bone, Loading, rows } from '@/ui/skeleton';
import { o, OwnersPage, s, t } from '../owners-ui';

export default function ProfitLoading() {
  return (
    <Loading label="Profit">
      <OwnersPage current="/admin/owners/profit" sub="Each month’s profit, split by shares, then paid out" drafts={0} actions={<span className={`${s.btn} ${s.primary}`}>Run a month</span>}>
        <div className={o.cols}>
          <section className={s.card}>
            <h2 className={t.h2}>
              Profit by month <small>payments collected − expenses − gross payroll</small>
            </h2>
            <div>
              <div className={`${s.thead} ${o.theadM}`} aria-hidden="true">
                <span>Month</span>
                <span className={s.r}>Collected</span>
                <span className={s.r}>Expenses</span>
                <span className={s.r}>Payroll</span>
                <span className={s.r}>Profit</span>
                <span>Split</span>
                <span>Status</span>
                <span />
              </div>
              {rows(1, () => (
                <div className={o.mrow}>
                  <span className={o.mMonth}>
                    <Bone w={12} />
                  </span>
                  <span className={`${o.mN} ${o.mCol}`}>
                    <Bone w={9} />
                  </span>
                  <span className={`${o.mN} ${o.mExp}`}>
                    <Bone w={9} />
                  </span>
                  <span className={`${o.mN} ${o.mPay}`}>
                    <Bone w={9} />
                  </span>
                  <span className={o.mMath}>
                    <Bone w={26} />
                  </span>
                  <span className={o.mProfit}>
                    <Bone w={9} />
                  </span>
                  <span className={`${o.mSplit} ${o.split}`}>
                    {rows(2, () => (
                      <span>
                        <Bone w={20} />
                      </span>
                    ))}
                  </span>
                  <span className={o.mStatus}>
                    <span className={s.pill}>
                      <Bone w={6} />
                    </span>
                  </span>
                  <span className={o.mAct}>
                    {rows(2, () => (
                      <Block className="h-[46px] w-[170px] max-sm:w-full" />
                    ))}
                  </span>
                </div>
              ))}
            </div>
            <p className={s.hint}>A draft keeps up with new payments, expenses and payroll. Approve it once the month has ended and its payrolls are approved; then the split is final, the month is closed to changes, and payouts can be recorded.</p>
          </section>

          <section className={s.card}>
            <div className={o.shareHead}>
              <h2 className={t.h2}>Profit shares</h2>
              <span className={`${t.mini} ${t.miniGhost}`}>Edit shares</span>
            </div>
            {rows(2, () => (
              <div className={o.share}>
                <span>
                  <Bone w={5} />
                </span>
                <span className={o.bar} />
                <span>
                  <Bone w={3} />
                </span>
              </div>
            ))}
            <p className={s.hint}>Approved months keep the split they were approved with.</p>
          </section>
        </div>
      </OwnersPage>
    </Loading>
  );
}
