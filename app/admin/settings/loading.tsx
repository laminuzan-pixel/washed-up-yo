// Setup › General while it loads. Mirrors app/admin/settings/page.tsx.
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { s, SetupPage, t, u } from './setup-ui';

export default function GeneralLoading() {
  return (
    <Loading label="Setup">
      <SetupPage current="/admin/settings" sub="The add-on fee and your shop-tablet PIN">
        <div className={u.cols}>
          <section className={s.card}>
            <div className={u.cardhead}>
              <div>
                <h2 className={t.h2}>
                  Add-on fee{' '}
                  <small>
                    <Bone w={22} />
                  </small>
                </h2>
                <p>Added to every order by its total kilos. Vouchers never discount it. Changes apply to new orders only.</p>
              </div>
              <span className={`${t.mini} ${t.miniGhost}`}>Edit fee table</span>
            </div>
            <div>
              <div className={`${s.thead} ${u.theadB}`}>
                <span>Order weight</span>
                <span className={s.r}>Fee</span>
              </div>
              <div className={u.brk}>
                {rows(12, () => (
                  <div className={u.brow2}>
                    <span>
                      <Bone w={16} />
                    </span>
                    <b>
                      <PesoBone w={5} />
                    </b>
                  </div>
                ))}
              </div>
            </div>
          </section>
          <section className={s.card}>
            <h2 className={t.h2}>Your shop-tablet PIN</h2>
            <p className={`${s.hint} ${u.hint14}`}>On the shop tablet, tap your name and enter this PIN to unlock owner-only counter actions such as voids. Owner pages still need your login.</p>
            <div className={u.pinrow}>
              <span className={s.pill}>
                <Bone w={6} />
              </span>
              <span className={`${t.mini} ${t.miniGhost}`}>
                <Bone w={9} />
              </span>
            </div>
          </section>
        </div>
      </SetupPage>
    </Loading>
  );
}
