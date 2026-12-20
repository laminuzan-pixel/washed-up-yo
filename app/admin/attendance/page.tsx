import Link from 'next/link';
import { Fragment } from 'react';
import { addDays, manilaDay, manilaTime, overtimeSteps, payPeriod } from '@/domain/time';
import { attendanceReview } from '@/modules/attendance';
import { listStaff } from '@/modules/identity';
import { listPayrolls } from '@/modules/payroll';
import { requireOwner } from '@/server/session';
import { Avatar } from '../customers/avatar';
import { byDay, dayLabel, Total } from '../money/money-ui';
import { AddShiftForm, ApproveAllOvertime, ApproveOvertime, CorrectForm, OvertimeForm } from '../staff/staff-forms';
import { Dialog, hm, PeriodSwitch, periodLabel, s, staffCounts, StaffPage, t } from '../staff/staff-ui';

const PATH = '/admin/attendance';
const MIN = 60_000;

/** One pay period of clock-ins, day by day: flags against each shift, overtime approved in the row, corrections in a dialog. */
export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ day?: string; do?: string; id?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const period = payPeriod(q.day && /^\d{4}-\d{2}-\d{2}$/.test(q.day) ? q.day : today);
  const current = period.start <= today && today <= period.end;
  const [review, counts, people, payrolls] = await Promise.all([attendanceReview(db, period, now), staffCounts(db, now), listStaff(db), listPayrolls(db)]);
  // Once this period's payroll is approved its overtime is settled, so it can't be approved or changed here.
  const settled = payrolls.some((p) => p.periodStart === period.start && p.status !== 'draft');
  const here = current ? PATH : `${PATH}?day=${period.start}`;
  const withDo = (more: string) => `${here}${here.includes('?') ? '&' : '?'}${more}`;

  const rows = review
    .flatMap((r) => r.days.map((d) => ({ ...d, staffId: r.staffId, name: r.name })))
    // Newest day first; within a day, in the order people clocked in.
    .sort((a, b) => b.day.localeCompare(a.day) || a.clockIn.getTime() - b.clockIn.getTime());
  const missing = rows.filter((d) => d.missingClockOut).length;
  const toApprove = settled ? [] : rows.filter((d) => d.extraMinutes > 0 && !d.approvedOvertimeMinutes);
  const waiting = toApprove.length;
  const needs = missing + waiting;
  const fixing = q.do === 'fix' ? rows.find((d) => d.attendanceId === q.id) : undefined;
  const partOf = q.do === 'ot' && !settled ? rows.find((d) => d.attendanceId === q.id && d.extraMinutes > 0) : undefined;
  const prev = payPeriod(addDays(period.start, -1));
  const next = payPeriod(addDays(period.end, 1));

  const summary = (r: (typeof review)[number]) => {
    const late = r.days.reduce((n, d) => n + d.lateMinutes, 0);
    const early = r.days.reduce((n, d) => n + d.earlyMinutes, 0);
    return [late ? `Late ${hm(late)}` : 'On time', early ? `left early ${hm(early)}` : '', r.overtimeMinutes ? `overtime ${hm(r.overtimeMinutes)} approved` : 'no overtime'].filter(Boolean).join(' · ');
  };

  return (
    <StaffPage
      current={PATH}
      sub={`${periodLabel(period.start, period.end, true)}${current ? ', so far' : ''}`}
      warn={needs ? `${needs} ${needs === 1 ? 'needs' : 'need'} you` : undefined}
      counts={counts}
      actions={
        <>
          {waiting > 1 && <ApproveAllOvertime items={toApprove.map((d) => ({ attendanceId: d.attendanceId, minutes: d.extraMinutes }))} label={hm(toApprove.reduce((n, d) => n + d.extraMinutes, 0))} />}
          <Link href={withDo('do=add')} scroll={false} className={s.btn}>
            Add a missed shift
          </Link>
          <a className={s.btn} href={`/admin/export?${new URLSearchParams({ report: 'attendance', from: period.start, to: period.end })}`}>
            Export to Excel
          </a>
          <PeriodSwitch
          label={periodLabel(period.start, period.end)}
          prev={{ href: `${PATH}?day=${prev.start}`, label: periodLabel(prev.start, prev.end) }}
          next={current ? undefined : { href: next.start <= today && today <= next.end ? PATH : `${PATH}?day=${next.start}`, label: periodLabel(next.start, next.end) }}
          />
        </>
      }
    >
      <section className={s.card} aria-label="Attendance">
        <div className={s.totals}>
          {review.map((r) => (
            <Total key={r.staffId} label={r.name} value={`${r.daysWorked} ${r.daysWorked === 1 ? 'day' : 'days'}`} note={summary(r)} />
          ))}
          <Total
            label="Needs you"
            value={String(needs)}
            note={needs ? [missing && `${missing} missing clock-out${missing === 1 ? '' : 's'}`, waiting && `${waiting} overtime to approve`].filter(Boolean).join(' · ') : 'Nothing to fix'}
            warn={needs > 0}
          />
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
          {byDay(rows, (d) => d.day).map((g) => {
            const open = g.rows.filter((d) => !d.clockOut && !d.missingClockOut).length;
            return (
              <Fragment key={g.day}>
                <div className={s.day}>
                  {/* The date as its own span, styled like the note: the canvas draws it 13px and muted. */}
                  <span>{dayLabel(g.day)}</span>
                  <span>{g.day === today ? `Today · ${open} on shift` : `${g.rows.length} ${g.rows.length === 1 ? 'clock-in' : 'clock-ins'}`}</span>
                </div>
                {g.rows.map((d) => {
                  const live = !d.clockOut && !d.missingClockOut;
                  const worked = d.clockOut ? hm(Math.round((d.clockOut.getTime() - d.clockIn.getTime()) / MIN)) : live ? `${hm(Math.round((now.getTime() - d.clockIn.getTime()) / MIN))} so far` : '—';
                  return (
                    <div key={d.attendanceId} className={t.arow}>
                      <span className={`${t.aWho} ${t.who}`}>
                        <Avatar id={d.staffId} name={d.name} owes={false} small />
                        <span>
                          <b>{d.name.split(' ')[0]}</b>
                        </span>
                      </span>
                      <span className={t.aIn}>{manilaTime(d.clockIn)}</span>
                      <span className={`${t.aOut} ${live ? t.live : d.missingClockOut ? t.miss : ''}`}>{d.clockOut ? manilaTime(d.clockOut) : live ? 'On shift' : 'No clock-out'}</span>
                      <span className={t.aHrs}>{worked || '0m'}</span>
                      <span className={`${t.aFlags} ${t.flags}`}>
                        {d.lateMinutes > 0 && <span className={`${s.pill} ${s.pillWarn}`}>Late {d.lateMinutes} min</span>}
                        {d.earlyMinutes > 0 && <span className={`${s.pill} ${s.pillWarn}`}>Left {d.earlyMinutes} min early</span>}
                        {d.missingClockOut && <span className={`${s.pill} ${s.pillBad}`}>No clock-out</span>}
                        {d.correctedBy && <span className={s.pill} title={d.correctionReason ?? undefined}>Corrected by {d.correctedBy}</span>}
                      </span>
                      <span className={t.aExtra}>{hm(d.extraMinutes)}</span>
                      <span className={t.aOt}>
                        {d.extraMinutes > 0 && !d.approvedOvertimeMinutes && !settled && <ApproveOvertime attendanceId={d.attendanceId} minutes={d.extraMinutes} label={hm(d.extraMinutes)} />}
                        {d.approvedOvertimeMinutes > 0 && <span className={`${s.pill} ${s.pillOk}`}>Approved {hm(d.approvedOvertimeMinutes)}</span>}
                        {(d.approvedOvertimeMinutes > 0 || d.extraMinutes > 30) && !settled && (
                          <Link className={s.link} href={withDo(`do=ot&id=${d.attendanceId}`)} scroll={false}>
                            {d.approvedOvertimeMinutes ? 'Change' : 'Approve less'}
                          </Link>
                        )}
                      </span>
                      <span className={t.aFix}>
                        <Link className={s.link} href={withDo(`do=fix&id=${d.attendanceId}`)} scroll={false}>
                          {d.missingClockOut ? 'Add clock-out' : 'Correct'}
                        </Link>
                      </span>
                    </div>
                  );
                })}
              </Fragment>
            );
          })}
          {rows.length === 0 && <p className={s.empty}>No clock-ins in this period.</p>}
        </div>
        <p className={s.hint}>Overtime counts only once approved. Undertime is late clock-ins plus early clock-outs against each person’s shift.</p>
      </section>

      {q.do === 'add' && (
        <Dialog title="Add a missed shift" closeHref={here} hint="For a day someone worked but never clocked in. Kept in the change history with your reason.">
          <AddShiftForm staff={people.filter((p) => p.active)} day={current ? today : period.end} closeHref={here} />
        </Dialog>
      )}
      {partOf && (
        <Dialog
          title={`Overtime · ${partOf.name.split(' ')[0]} · ${dayLabel(partOf.day)}`}
          closeHref={here}
          hint={`${hm(partOf.extraMinutes)} after the shift. Pick how much counts; you can change it until this period's payroll is approved.`}
        >
          <OvertimeForm
            key={partOf.attendanceId}
            attendanceId={partOf.attendanceId}
            approved={partOf.approvedOvertimeMinutes}
            options={[
              ...(partOf.approvedOvertimeMinutes ? [{ minutes: 0, label: 'None' }] : []),
              ...overtimeSteps(partOf.extraMinutes).map((m) => ({ minutes: m, label: m === partOf.extraMinutes ? `All ${hm(m)}` : hm(m) })),
            ]}
            closeHref={here}
          />
        </Dialog>
      )}
      {fixing && (
        <Dialog title={`${fixing.name.split(' ')[0]} · ${dayLabel(fixing.day)}`} closeHref={here} hint="Changes are kept in the change history with your reason.">
          <CorrectForm
            key={fixing.attendanceId}
            day={{ attendanceId: fixing.attendanceId, clockIn: fixing.clockIn.toISOString(), clockOut: fixing.clockOut?.toISOString() ?? null, extraMinutes: fixing.extraMinutes, approvedOvertimeMinutes: fixing.approvedOvertimeMinutes }}
            closeHref={here}
          />
        </Dialog>
      )}
    </StaffPage>
  );
}
