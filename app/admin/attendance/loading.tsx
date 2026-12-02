// Attendance while it loads: this pay period's heading and the table's own columns, the clock-ins greyed.
// Mirrors app/admin/attendance/page.tsx.
import { manilaDay, payPeriod } from '@/domain/time';
import { Block, Bone, Loading, rows } from '@/ui/skeleton';
import { AvatarSkeleton, TotalSkeleton } from '../staff/staff-skeleton';
import { periodLabel, s, StaffPage, t } from '../staff/staff-ui';

const Chevron = ({ d }: { d: string }) => (
  <span aria-disabled="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  </span>
);

export default function AttendanceLoading() {
  // The page opens on the current pay period; only its figures need the database.
  const period = payPeriod(manilaDay(new Date()));
  return (
    <Loading label="Attendance">
      <StaffPage
        current="/admin/attendance"
        sub={`${periodLabel(period.start, period.end, true)}, so far`}
        counts={{ needs: 0, drafts: 0 }}
        actions={
          <>
            <span className={s.btn}>Add a missed shift</span>
            <span className={s.btn}>Export to Excel</span>
            <div className={t.per}>
              <Chevron d="M15 6l-6 6 6 6" />
              <span className={t.perLabel}>{periodLabel(period.start, period.end)}</span>
              <Chevron d="M9 6l6 6-6 6" />
            </div>
          </>
        }
      >
        <section className={s.card}>
          <div className={s.totals}>
            {rows(2, () => (
              <TotalSkeleton
                value={6}
                note={
                  <>
                    <Bone w={14} /> <Bone w={9} />
                  </>
                }
              />
            ))}
            <TotalSkeleton label="Needs you" value={2} note={12} />
          </div>
          <div>
            <div className={`${s.thead} ${t.theadA}`} aria-hidden="true">
              <span>Who</span>
              <span>In</span>
              <span>Out</span>
              <span className={s.r}>Worked</span>
              <span>Flags</span>
              <span className={s.r}>After shift</span>
              <span>Overtime</span>
              <span />
            </div>
            {rows(2, () => (
              <>
                <div className={s.day}>
                  <span>
                    <Bone w={10} />
                  </span>
                  <span>
                    <Bone w={12} />
                  </span>
                </div>
                {rows(2, () => (
                  <div className={t.arow}>
                    <span className={`${t.aWho} ${t.who}`}>
                      <AvatarSkeleton />
                      <span>
                        <b>
                          <Bone w={6} />
                        </b>
                      </span>
                    </span>
                    <span className={t.aIn}>
                      <Bone w={7} />
                    </span>
                    <span className={t.aOut}>
                      <Bone w={7} />
                    </span>
                    <span className={t.aHrs}>
                      <Bone w={6} />
                    </span>
                    <span className={`${t.aFlags} ${t.flags}`} />
                    <span className={t.aExtra} />
                    <span className={t.aOt}>
                      <Block className="h-10 w-[110px]" />
                    </span>
                    <span className={t.aFix}>
                      <span className={s.link}>Correct</span>
                    </span>
                  </div>
                ))}
              </>
            ))}
          </div>
          <p className={s.hint}>Overtime counts only once approved. Undertime is late clock-ins plus early clock-outs against each person’s shift.</p>
        </section>
      </StaffPage>
    </Loading>
  );
}
