// Setup › Services and prices while it loads. Mirrors app/admin/services/page.tsx.
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { s, SetupPage, t, TotalSkeleton, u } from '../settings/setup-ui';

export default function ServicesLoading() {
  return (
    <Loading label="services and prices">
      <SetupPage current="/admin/services" sub="What the counter can charge for, and at what price" actions={<span className={`${s.btn} ${s.primary}`}>Add a service</span>}>
        <section className={s.card}>
          <div className={s.totals}>
            <TotalSkeleton label="Services on" value={2} note={6} />
            <TotalSkeleton label="Orders this month" value={3} note={8} />
            <TotalSkeleton label="Most used" value={7} note={12} />
          </div>
          <div>
            <div className={`${s.thead} ${u.theadS}`}>
              <span>Service</span>
              <span>Charged per</span>
              <span className={s.r}>Rate</span>
              <span className={s.r}>Minimum</span>
              <span className={s.r}>Orders this month</span>
              <span>Status</span>
              <span />
            </div>
            {rows(3, () => (
              <div className={u.srow}>
                <span className={u.sName}>
                  <Bone w={9} />
                </span>
                <span className={u.sPer}>
                  <Bone w={7} />
                </span>
                <span className={u.sRate}>
                  <span className={t.l}>Rate</span>
                  <PesoBone w={9} />
                </span>
                <span className={u.sMin}>
                  <span className={t.l}>Minimum</span>
                  <PesoBone w={6} />
                </span>
                <span className={u.sOrders}>
                  <span className={t.l}>This month</span>
                  <Bone w={9} />
                </span>
                <span className={u.sStatus}>
                  <span className={s.pill}>
                    <Bone w={2} />
                  </span>
                </span>
                <span className={u.sEdit}>
                  <span className={s.link}>Edit</span>
                </span>
              </div>
            ))}
          </div>
          <p className={s.hint}>Price changes apply to new orders only. A service that’s off stays on old orders but can’t be picked for new ones.</p>
        </section>
      </SetupPage>
    </Loading>
  );
}
