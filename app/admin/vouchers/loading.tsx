// Setup › Vouchers while it loads. Mirrors app/admin/vouchers/page.tsx.
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { s, SetupPage, t, TotalSkeleton, u } from '../settings/setup-ui';

export default function VouchersLoading() {
  return (
    <Loading label="vouchers">
      <SetupPage
        current="/admin/vouchers"
        sub="Discount codes customers give at the counter"
        actions={
          <>
            <span className={`${s.btn} ${s.primary}`}>New voucher</span>
            <span className={s.btn}>Single-use voucher</span>
          </>
        }
      >
        <section className={s.card}>
          <div className={s.totals}>
            <TotalSkeleton label="Vouchers on" value={2} note={10} />
            <TotalSkeleton label="Used this month" value={2} note={10} />
            <TotalSkeleton label="Given this month" value={6} note="off order totals, add-on fee included" peso />
          </div>
          <div className={s.chips}>
            {['Everything', 'On', 'Off', 'Single-use'].map((label, i) => (
              <span key={label} className={s.chip} aria-pressed={i === 0}>
                {label} · <Bone w={1} />
              </span>
            ))}
          </div>
          <div>
            <div className={`${s.thead} ${u.theadV}`}>
              <span>Code</span>
              <span>Discount</span>
              <span>Rules</span>
              <span className={s.r}>Uses</span>
              <span className={s.r}>Given</span>
              <span>Status</span>
              <span />
            </div>
            {rows(3, () => (
              <div className={u.vrow}>
                <span className={u.vCode}>
                  <span className={u.code}>
                    <Bone w={8} />
                  </span>
                  <small>
                    <Bone w={14} />
                  </small>
                </span>
                <span className={u.vDisc}>
                  <PesoBone w={6} />
                </span>
                <span className={u.vRules}>
                  <Bone w={24} />
                </span>
                <span className={u.vUses}>
                  <Bone w={3} />
                  <small>
                    <PesoBone w={9} />
                  </small>
                </span>
                <span className={u.vGiven}>
                  <PesoBone w={6} />
                </span>
                <span className={u.vStatus}>
                  <span className={s.pill}>
                    <Bone w={2} />
                  </span>
                </span>
                <span className={u.vActs}>
                  <span className={s.link}>Edit</span>
                  <span className={`${s.link} ${t.linkBtn}`}>
                    <Bone w={6} />
                  </span>
                </span>
              </div>
            ))}
          </div>
          <p className={s.hint}>One voucher per order. Vouchers discount the whole order, add-on fee included.</p>
        </section>
      </SetupPage>
    </Loading>
  );
}
