// Owner balances while they load: the statement's own layout and column names, the figures greyed.
// Mirrors app/admin/owners/page.tsx.
import { Bone, Loading, rows } from '@/ui/skeleton';
import { TotalSkeleton } from '../staff/staff-skeleton';
import { o, OwnersPage, s } from './owners-ui';

export default function OwnersLoading() {
  return (
    <Loading label="Owner balances">
      <OwnersPage current="/admin/owners" sub="What the shop owes each owner, day by day" drafts={0}>
        <section className={s.card}>
          <div className={s.totals}>
            <TotalSkeleton value={8} note={
              <>
                <Bone w={14} /> <Bone w={9} />
              </>
            } />
            <TotalSkeleton value={8} note={10} />
            <TotalSkeleton label="Profit not paid yet" value={8} note={
              <>
                <Bone w={13} /> <Bone w={8} />
              </>
            } />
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
            <div className={`${s.thead} ${o.theadB}`} aria-hidden="true">
              <span>Kind</span>
              <span>What</span>
              <span>Owner</span>
              <span className={s.r}>Change</span>
              <span className={s.r}>Balance after</span>
            </div>
            {rows(2, (day) => (
              <>
                <div className={s.day}>
                  <span>
                    <Bone w={10} />
                  </span>
                  <span>
                    <Bone w={14} />
                  </span>
                </div>
                {rows(day + 1, () => (
                  <div className={o.row}>
                    <span className={o.kind}>
                      <span className={s.kind}>
                        <i />
                        <Bone w={9} />
                      </span>
                    </span>
                    <span className={o.what}>
                      <Bone w={12} /> <Bone w={10} />
                    </span>
                    <span className={o.who}>
                      <Bone w={5} />
                    </span>
                    <span className={`${o.chg} ${s.amt}`}>
                      <Bone w={8} />
                    </span>
                    <span className={o.bal}>
                      <Bone w={14} />
                    </span>
                  </div>
                ))}
              </>
            ))}
          </div>
          <p className={s.hint}>
            A balance rises when an owner pays shop expenses, advances or payroll from their own pocket, and falls with remittances and with GCash payments that land in their GCash. Money
            that leaves the shop GCash raises the account holder’s balance back, a profit payout included; so does a payout kept from money they already took home. A profit payout in
            drawer cash leaves balances alone.
          </p>
        </section>
      </OwnersPage>
    </Loading>
  );
}
