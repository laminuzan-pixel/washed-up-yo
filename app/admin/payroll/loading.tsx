// Payroll while it loads: the payroll card's own layout and column names, the lines greyed.
// Mirrors app/admin/payroll/page.tsx.
import { Icon } from '@/ui/icons';
import { Block, Bone, Loading, rows } from '@/ui/skeleton';
import { AvatarSkeleton, TotalSkeleton } from '../staff/staff-skeleton';
import { s, StaffPage, t } from '../staff/staff-ui';

const cols = [
  ['pDays', 'Days', 2],
  ['pBasic', 'Basic', 9],
  ['pAllow', 'Allowance', 7],
  ['pOt', 'Overtime', 6],
  ['pUt', 'Undertime', 6],
  ['pAdj', 'Adjustment', 2],
  ['pGross', 'Gross', 9],
  ['pAdv', 'Advance', 6],
] as const;

export default function PayrollLoading() {
  return (
    <Loading label="Payroll">
      <StaffPage
        current="/admin/payroll"
        sub="Paid twice a month: 1st–15th on the 20th, 16th–end on the 5th"
        counts={{ needs: 0, drafts: 0 }}
        actions={
          <>
            <span className={s.btn}>Generate a payroll</span>
            <span className={s.btn}>Export to Excel</span>
          </>
        }
      >
        <div className="relative flex min-h-11 items-center justify-between rounded-xl border-[1.5px] border-line-strong bg-white pr-3 pl-10 text-[15px] font-bold">
          <Icon name="calendar" className="absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-muted" />
          <Bone w={18} />
          <Icon name="chevron" className="size-4 text-ink-muted" />
        </div>

        <section className={s.card}>
          <div className={t.runbar}>
            <h2 className={t.h2}>
              <Bone w={16} />{' '}
              <span className={s.pill}>
                <Bone w={5} />
              </span>{' '}
              <small>
                <Bone w={14} />
              </small>
            </h2>
            <span className={`${s.link} ${t.linkBtn}`}>Print payslips</span>
          </div>
          <div className={s.totals}>
            <TotalSkeleton label="Gross" value={9} note={14} />
            <TotalSkeleton label="Advance deductions" value={8} note={14} />
            <TotalSkeleton value={9} note={12} />
          </div>
          <div>
            <div className={`${s.thead} ${t.theadP}`} aria-hidden="true">
              <span>Name</span>
              {cols.map(([, label]) => (
                <span key={label} className={s.r}>
                  {label}
                </span>
              ))}
              <span className={s.r}>Net</span>
              <span />
            </div>
            {rows(3, () => (
              <div className={t.prow}>
                <span className={`${t.pWho} ${t.who}`}>
                  <AvatarSkeleton />
                  <span>
                    <b>
                      <Bone w={12} />
                    </b>
                    <small>
                      <Bone w={10} />
                    </small>
                  </span>
                </span>
                {cols.map(([cls, label, w]) => (
                  <span key={cls} className={t[cls]}>
                    <span className={t.l}>{label}</span>
                    <Bone w={w} />
                    {(cls === 'pOt' || cls === 'pUt') && (
                      <span className={t.sub2}>
                        <Bone w={4} />
                      </span>
                    )}
                  </span>
                ))}
                <span className={t.pNet}>
                  <Bone w={9} />
                </span>
                <span className={t.pEdit} />
              </div>
            ))}
            <div className={t.ptot}>
              <p>
                <span>Gross</span>
                <b>
                  <Bone w={9} />
                </b>
              </p>
              <p>
                <span>Advance deductions</span>
                <b>
                  <Bone w={8} />
                </b>
              </p>
              <p className={t.ptotNet}>
                <span>
                  <Bone w={8} />
                </span>
                <span>
                  <Bone w={9} />
                </span>
              </p>
            </div>
          </div>
          <div className={t.approve}>
            <p>
              <b>
                <Bone w="60%" />
              </b>
              <Bone w="95%" />
            </p>
            <Block className="h-[66px] min-w-0 flex-[0_1_430px] max-sm:h-[124px]" />
          </div>
        </section>
      </StaffPage>
    </Loading>
  );
}
