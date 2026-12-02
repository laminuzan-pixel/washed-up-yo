import Link from 'next/link';
import { peso } from '@/domain/money';
import { manilaDay, manilaTime } from '@/domain/time';
import { attendanceReview } from '@/modules/attendance';
import { listStaff } from '@/modules/identity';
import { advanceBalances } from '@/modules/payroll';
import { requireOwner } from '@/server/session';
import { Avatar } from '../customers/avatar';
import { Total } from '../money/money-ui';
import { SetActive, StaffForm } from './staff-forms';
import { clock, Dialog, s, staffCounts, StaffPage, t } from './staff-ui';

const PATH = '/admin/staff';


/** Who works here: shift, pay, what they owe and whether they're in today. Add and Edit open dialogs. */
export default async function StaffListPage({ searchParams }: { searchParams: Promise<{ do?: string; id?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const [staff, todays, balances, counts] = await Promise.all([listStaff(db), attendanceReview(db, { start: today, end: today }, now), advanceBalances(db), staffCounts(db, now)]);
  const active = staff.filter((p) => p.active);
  const inactive = staff.filter((p) => !p.active);
  const owed = new Map(balances.map((b) => [b.staffId, b.balance]));
  const lastToday = new Map(todays.map((r) => [r.staffId, r.days.at(-1)!]));
  const onShift = active.filter((p) => lastToday.get(p.id) && !lastToday.get(p.id)!.clockOut);
  const owedTotal = active.reduce((n, p) => n + (owed.get(p.id) ?? 0), 0);
  const owing = active.filter((p) => (owed.get(p.id) ?? 0) > 0).length;
  const editing = q.do === 'edit' ? staff.find((p) => p.id === q.id) : undefined;
  const onText = onShift.length === active.length && active.length > 1 ? (active.length === 2 ? 'both' : 'all') : String(onShift.length);

  const status = (id: string) => {
    const d = lastToday.get(id);
    if (!d) return { text: 'Not in today', on: false };
    if (!d.clockOut) return { text: `On shift since ${manilaTime(d.clockIn)}`, on: true };
    return { text: `Left at ${manilaTime(d.clockOut)}`, on: false };
  };

  return (
    <StaffPage
      current={PATH}
      sub={`${active.length} active · ${onText} on shift now`}
      counts={counts}
      actions={
        <Link href={`${PATH}?do=new`} scroll={false} className={`${s.btn} ${s.primary}`}>
          Add staff
        </Link>
      }
    >
      <section className={s.card} aria-label="Staff list">
        <div className={s.totals}>
          <Total
            label="On shift now"
            value={`${onShift.length} of ${active.length}`}
            note={onShift.length ? onShift.map((p) => `${p.name.split(' ')[0]} since ${manilaTime(lastToday.get(p.id)!.clockIn)}`).join(' · ') : 'Nobody has clocked in yet'}
          />
          <Total label={active.length === 2 ? 'Daily pay, both' : 'Daily pay, everyone'} value={peso(active.reduce((n, p) => n + p.dailyRate, 0))} note="plus allowances" />
          <Total label="Advances owed" value={peso(owedTotal)} note={`${owing} ${owing === 1 ? 'person' : 'people'}`} warn={owedTotal > 0} />
        </div>

        {active.length === 0 ? (
          <p className={s.empty}>No staff yet. Add the counter staff; they clock in on the shop tablet with their 4-digit PIN.</p>
        ) : (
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
            {active.map((p) => {
              const st = status(p.id);
              const o = owed.get(p.id) ?? 0;
              return (
                <div key={p.id} className={t.srow}>
                  <span className={`${t.sWho} ${t.who}`}>
                    <Avatar id={p.id} name={p.name} owes={false} small />
                    <span>
                      <b>{p.name}</b>
                      <small>PIN set · clocks in on the tablet</small>
                    </span>
                  </span>
                  <span className={t.sSched}>
                    <span className={t.l}>Shift</span>
                    {clock(p.shiftStart)} – {clock(p.shiftEnd)}
                  </span>
                  <span className={`${t.sRate} ${s.amt}`}>
                    <span className={t.l}>Daily rate</span>
                    {peso(p.dailyRate)}
                  </span>
                  <span className={t.sAllow}>
                    <span className={t.l}>Allowance</span>
                    {peso(p.allowance)} {p.allowanceType === 'per_day' ? 'a day worked' : 'each payday'}
                  </span>
                  <span className={`${t.sOwed} ${s.amt} ${o ? t.warn : s.none}`}>
                    <span className={t.l}>Advance owed</span>
                    {o ? peso(o) : '—'}
                  </span>
                  <span className={t.sNow}>
                    <span className={`${s.pill} ${st.on ? s.pillOk : ''}`}>
                      {st.on && <span className={t.dot} />}
                      {st.text}
                    </span>
                  </span>
                  <span className={t.sEdit}>
                    <Link className={s.link} href={`${PATH}?do=edit&id=${p.id}`} scroll={false}>
                      Edit
                    </Link>
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {inactive.map((p) => (
          <div key={p.id} className={t.off}>
            <Avatar id={p.id} name={p.name} owes={false} small />
            <p>
              <b>{p.name}</b> · not active, hidden from the tablet
            </p>
            <SetActive staff={p} active label="Reactivate" />
          </div>
        ))}
        <p className={s.hint}>Staff clock in and out on the shop tablet with their 4-digit PIN. Shift times set the late and early flags; daily rate and allowance feed payroll.</p>
      </section>

      {q.do === 'new' && (
        <Dialog title="Add staff" closeHref={PATH}>
          <StaffForm closeHref={PATH} />
        </Dialog>
      )}
      {editing && (
        <Dialog title={`Edit ${editing.name}`} closeHref={PATH}>
          <StaffForm key={editing.id} staff={editing} closeHref={PATH} />
        </Dialog>
      )}
    </StaffPage>
  );
}
