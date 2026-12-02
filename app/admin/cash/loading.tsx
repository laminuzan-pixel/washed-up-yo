// Cash and remittances while it loads: the three accounts and the closings list with the figures greyed. Mirrors ./page.tsx.
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { MoneyPage, s } from '../money/money-ui';

export default function CashLoading() {
  return (
    <Loading label="cash and remittances">
      <MoneyPage
        current="/admin/cash"
        sub="Where the cash and GCash are right now"
        missing={0}
        actions={
          <>
            <span className={`${s.btn} ${s.primary}`}>Record a remittance</span>
            <span className={s.btn}>Adjustment</span>
            <span className={s.btn}>Export closings</span>
          </>
        }
      >
        <div className={s.accts}>
          {['Drawer, expected now', 'Shop GCash', 'GCash in today'].map((label, i) => (
            <section key={label} className={`${s.card} ${s.acct}`}>
              <p className={s.eyebrow}>{label}</p>
              <p className={s.big}>
                <Bone w={8} />
              </p>
              <div className={s.acctFoot}>
                {/* The drawer's "Counted … at the … closing · … since" runs to two lines. */}
                <span>
                  <PesoBone w={i ? 16 : 30} />
                  {i === 0 && (
                    <>
                      <br />
                      <Bone w={5} />
                    </>
                  )}
                </span>
              </div>
            </section>
          ))}
        </div>

        <section className={s.card}>
          <h2 className={s.cardTitle}>
            Cash closings
            <span className={s.sub} style={{ fontSize: 14 }}>
              <Bone w={26} />
            </span>
          </h2>
          <div>
            <div className={`${s.thead} ${s.theadC}`}>
              <span>Day</span>
              <span className={s.r}>Expected</span>
              <span className={s.r}>Counted</span>
              <span className={s.r}>Difference</span>
              <span>Counted by</span>
            </div>
            {rows(8, () => (
              <div className={s.crow}>
                <span className={s.cDay}>
                  <Bone w={10} />
                </span>
                <span className={s.cExp}>
                  <span className={s.lbl}>Expected</span>
                  <PesoBone w={8} />
                </span>
                <span className={s.cCnt}>
                  <span className={s.lbl}>Counted</span>
                  <PesoBone w={8} />
                </span>
                <span className={s.cDiff}>
                  <span className={s.pill}>
                    <PesoBone w={6} />
                  </span>
                </span>
                <span className={s.cBy}>
                  <Bone w={12} />
                </span>
              </div>
            ))}
          </div>
        </section>
      </MoneyPage>
    </Loading>
  );
}
