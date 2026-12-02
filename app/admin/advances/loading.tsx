// Cash advances while they load: balances and the statement in their own layout, the figures greyed.
// Mirrors app/admin/advances/page.tsx.
import { Bone, Loading, rows } from '@/ui/skeleton';
import { AvatarSkeleton, TotalSkeleton } from '../staff/staff-skeleton';
import { s, StaffPage, t } from '../staff/staff-ui';

export default function AdvancesLoading() {
  return (
    <Loading label="Cash advances">
      <StaffPage
        current="/admin/advances"
        sub="Owed by staff, paid back through payroll"
        counts={{ needs: 0, drafts: 0 }}
        actions={<span className={`${s.btn} ${s.primary}`}>Give an advance</span>}
      >
        <section className={s.card}>
          <div className={s.totals}>
            <TotalSkeleton label="Owed by staff" value={8} note={8} />
            <TotalSkeleton
              label={
                <>
                  <Bone w={12} /> <Bone w={10} />
                </>
              }
              value={8}
              note={
                <>
                  <Bone w={10} /> <Bone w={8} />
                </>
              }
            />
            <TotalSkeleton label="Given this month" value={8} note={10} />
          </div>
          <div>
            {rows(3, () => (
              <div className={t.bal}>
                <span className={`${t.bWho} ${t.who}`}>
                  <AvatarSkeleton />
                  <span>
                    <b>
                      <Bone w={12} />
                    </b>
                    <small>
                      <Bone w={24} />
                    </small>
                  </span>
                </span>
                <span className={t.bOwes}>
                  <Bone w={7} />
                </span>
                <span className={t.bAfter}>
                  <Bone w={30} />
                </span>
                <span className={t.bAdj}>
                  <span className={s.link}>Adjust</span>
                </span>
              </div>
            ))}
          </div>
          <div className={s.chips}>
            <span className={s.chip} aria-pressed="true">
              Everyone
            </span>
            {rows(3, () => (
              <span className={s.chip}>
                <Bone w={3.5} />
              </span>
            ))}
          </div>
          <div>
            <div className={`${s.thead} ${t.theadV}`} aria-hidden="true">
              <span>Kind · who</span>
              <span>Details</span>
              <span>By</span>
              <span className={s.r}>Amount</span>
              <span className={s.r}>Balance after</span>
            </div>
            {rows(4, () => (
              <>
                <div className={s.day}>
                  <span>
                    <Bone w={10} />
                  </span>
                </div>
                {rows(1, () => (
                  <div className={t.vrow}>
                    <span className={t.vKind}>
                      <span className={s.kind}>
                        <i />
                        <Bone w={8} />
                      </span>
                      <span className={t.vWho}>
                        <Bone w={5} />
                      </span>
                    </span>
                    <span className={t.vWhat}>
                      <Bone w={14} />
                    </span>
                    <span className={t.vBy}>
                      <Bone w={5} />
                    </span>
                    <span className={`${t.vAmt} ${s.amt}`}>
                      <Bone w={8} />
                    </span>
                    <span className={t.vBal}>
                      <Bone w={8} />
                    </span>
                  </div>
                ))}
              </>
            ))}
          </div>
          <p className={s.hint}>Advances aren’t expenses. They sit on the staff member’s balance until a payroll takes them off.</p>
        </section>
      </StaffPage>
    </Loading>
  );
}
