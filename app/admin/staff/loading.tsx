// Staff while it loads: the list's own layout and column names, the people greyed. Mirrors app/admin/staff/page.tsx.
import { Bone, Loading, rows } from '@/ui/skeleton';
import { AvatarSkeleton, TotalSkeleton } from './staff-skeleton';
import { s, StaffPage, t } from './staff-ui';

export default function StaffLoading() {
  return (
    <Loading label="Staff">
      <StaffPage current="/admin/staff" sub={<Bone w={17} />} counts={{ needs: 0, drafts: 0 }} actions={<span className={`${s.btn} ${s.primary}`}>Add staff</span>}>
        <section className={s.card}>
          <div className={s.totals}>
            <TotalSkeleton label="On shift now" value={6} note={20} />
            <TotalSkeleton value={8} note={12} />
            <TotalSkeleton label="Advances owed" value={8} note={8} />
          </div>
          <div>
            <div className={`${s.thead} ${t.theadS}`} aria-hidden="true">
              <span>Name</span>
              <span>Shift</span>
              <span className={s.r}>Daily rate</span>
              <span>Allowance</span>
              <span className={s.r}>Advance owed</span>
              <span>Today</span>
              <span />
            </div>
            {rows(3, () => (
              <div className={t.srow}>
                <span className={`${t.sWho} ${t.who}`}>
                  <AvatarSkeleton />
                  <span>
                    <b>
                      <Bone w={12} />
                    </b>
                    <small>PIN set · clocks in on the tablet</small>
                  </span>
                </span>
                <span className={t.sSched}>
                  <span className={t.l}>Shift</span>
                  <Bone w={16} />
                </span>
                <span className={`${t.sRate} ${s.amt}`}>
                  <span className={t.l}>Daily rate</span>
                  <Bone w={7} />
                </span>
                <span className={t.sAllow}>
                  <span className={t.l}>Allowance</span>
                  <Bone w={16} />
                </span>
                <span className={`${t.sOwed} ${s.amt}`}>
                  <span className={t.l}>Advance owed</span>
                  <Bone w={7} />
                </span>
                <span className={t.sNow}>
                  <span className={s.pill}>
                    <Bone w={14} />
                  </span>
                </span>
                <span className={t.sEdit}>
                  <span className={s.link}>Edit</span>
                </span>
              </div>
            ))}
          </div>
          <p className={s.hint}>Staff clock in and out on the shop tablet with their 4-digit PIN. Shift times set the late and early flags; daily rate and allowance feed payroll.</p>
        </section>
      </StaffPage>
    </Loading>
  );
}
