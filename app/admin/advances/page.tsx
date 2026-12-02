import Link from 'next/link';
import { Fragment } from 'react';
import { peso } from '@/domain/money';
import { manilaDay, shortDay } from '@/domain/time';
import { drawerFor } from '@/modules/cash';
import { listOwners, listStaff } from '@/modules/identity';
import { advanceBalances, advanceHistory, getPayroll, listPayrolls } from '@/modules/payroll';
import { requireOwner } from '@/server/session';
import { Avatar } from '../customers/avatar';
import { byDay, dayLabel, hrefWith, Total } from '../money/money-ui';
import { AdjustAdvanceForm, GiveAdvanceForm } from '../staff/staff-forms';
import { Dialog, periodLabel, s, staffCounts, StaffPage, t } from '../staff/staff-ui';

const PATH = '/admin/advances';
const KIND = { advance: ['Advance', t.kAdvance], deduction: ['Payroll deduction', t.kDeduction], adjustment: ['Adjustment', t.kAdjust] } as const;
const signed = (c: number) => `${c > 0 ? '+' : '−'}${peso(Math.abs(c))}`;

/** What each person owes, what the next payroll takes off, and every advance and deduction as a statement. */
export default async function AdvancesPage({ searchParams }: { searchParams: Promise<{ who?: string; do?: string; staff?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const [balances, staff, owners, runs, drawer, counts] = await Promise.all([advanceBalances(db), listStaff(db), listOwners(db), listPayrolls(db), drawerFor(db, now), staffCounts(db, now)]);
  const draftRun = runs.find((r) => r.status === 'draft');
  const draft = draftRun ? await getPayroll(db, draftRun.id) : null;
  const histories = await Promise.all(balances.map(async (b) => ({ ...b, rows: await advanceHistory(db, b.staffId) })));
  const who = histories.find((h) => h.staffId === q.who)?.staffId;
  const cur = { who };
  const here = hrefWith(PATH, cur);
  const withDo = (more: Record<string, string>) => hrefWith(PATH, cur, more);

  const owedTotal = balances.reduce((n, b) => n + Math.max(0, b.balance), 0);
  const owing = balances.filter((b) => b.balance > 0).length;
  const offNext = draft?.lines.reduce((n, l) => n + l.advanceDeduction, 0) ?? 0;
  const month = today.slice(0, 7);
  const givenMonth = histories.flatMap((h) => h.rows).filter((r) => r.kind === 'advance' && r.day.startsWith(month));
  const rows = histories
    .filter((h) => !who || h.staffId === who)
    .flatMap((h) => h.rows.map((r) => ({ ...r, staffId: h.staffId, name: h.name })))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const adjusting = q.do === 'adjust' ? balances.find((b) => b.staffId === q.staff) : undefined;
  const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

  return (
    <StaffPage
      current={PATH}
      sub="Owed by staff, paid back through payroll"
      counts={counts}
      actions={
        <Link href={withDo({ do: 'give' })} scroll={false} className={`${s.btn} ${s.primary}`}>
          Give an advance
        </Link>
      }
    >
      <section className={s.card} aria-label="Cash advances">
        <div className={s.totals}>
          <Total label="Owed by staff" value={peso(owedTotal)} note={people(owing)} warn={owedTotal > 0} />
          {draft ? (
            <Total label={`Comes off the ${periodLabel(draft.periodStart, draft.periodEnd)} payroll`} value={peso(offNext)} note="once it’s approved" />
          ) : (
            <Total label="Comes off the next payroll" value="—" note="no payroll generated yet" />
          )}
          <Total label="Given this month" value={peso(givenMonth.reduce((n, r) => n + r.amount, 0))} note={`${givenMonth.length} ${givenMonth.length === 1 ? 'advance' : 'advances'}`} />
        </div>

        <div>
          {histories.map((h) => {
            const last = h.rows.find((r) => r.kind === 'advance');
            const line = draft?.lines.find((l) => l.staffId === h.staffId);
            const left = h.balance - (line?.advanceDeduction ?? 0);
            return (
              <div key={h.staffId} className={t.bal}>
                <span className={`${t.bWho} ${t.who}`}>
                  <Avatar id={h.staffId} name={h.name} owes={false} small />
                  <span>
                    <b>{h.name}</b>
                    <small>{last ? `Last advance ${last.day === today ? 'today' : shortDay(last.day)}, ${peso(last.amount)}` : 'No advances yet'}</small>
                  </span>
                </span>
                <span className={`${t.bOwes} ${h.balance > 0 ? t.warn : ''}`}>{peso(h.balance)}</span>
                <span className={t.bAfter}>
                  {line?.advanceDeduction ? `−${peso(line.advanceDeduction)} on ${shortDay(draft!.payDate)} → ${left > 0 ? `${peso(left)} left` : 'paid up'}` : h.balance > 0 ? 'Nothing comes off the next payroll yet' : 'Paid up'}
                </span>
                <span className={t.bAdj}>
                  <Link className={s.link} href={withDo({ do: 'adjust', staff: h.staffId })} scroll={false}>
                    Adjust
                  </Link>
                </span>
              </div>
            );
          })}
          {histories.length === 0 && <p className={s.empty}>No staff yet.</p>}
        </div>

        {histories.length > 1 && (
          <div className={s.chips} role="group" aria-label="Show advances for">
            {[{ id: undefined as string | undefined, label: 'Everyone' }, ...histories.map((h) => ({ id: h.staffId, label: h.name.split(' ')[0] }))].map((c) => (
              <Link key={c.label} href={hrefWith(PATH, cur, { who: c.id })} replace scroll={false} className={s.chip} aria-pressed={who === c.id}>
                {c.label}
              </Link>
            ))}
          </div>
        )}

        <div>
          <div className={`${s.thead} ${t.theadV}`} aria-hidden="true">
            <span>Kind · who</span>
            <span>Details</span>
            <span>By</span>
            <span className={s.r}>Amount</span>
            <span className={s.r}>Balance after</span>
          </div>
          {byDay(rows, (r) => r.day).map((g) => (
            <Fragment key={g.day}>
              <div className={s.day}>
                <span>{dayLabel(g.day)}</span>
              </div>
              {g.rows.map((r, i) => (
                <div key={i} className={t.vrow}>
                  <span className={t.vKind}>
                    <span className={`${s.kind} ${KIND[r.kind][1]}`}>
                      <i />
                      {KIND[r.kind][0]}
                    </span>
                    <span className={t.vWho}>{r.name.split(' ')[0]}</span>
                  </span>
                  <span className={t.vWhat}>{r.period ? `Payroll ${periodLabel(r.period.start, r.period.end)}` : r.from}</span>
                  <span className={t.vBy}>{r.by}</span>
                  <span className={`${t.vAmt} ${s.amt} ${r.amount < 0 ? s.in : s.out}`}>{signed(r.amount)}</span>
                  <span className={t.vBal}>{peso(r.balance)}</span>
                </div>
              ))}
            </Fragment>
          ))}
          {rows.length === 0 && <p className={s.empty}>No advances yet.</p>}
        </div>
        <p className={s.hint}>Advances aren’t expenses. They sit on the staff member’s balance until a payroll takes them off.</p>
      </section>

      {q.do === 'give' && (
        <Dialog title="Give a cash advance" closeHref={here}>
          <GiveAdvanceForm
            staff={staff.filter((p) => p.active)}
            owners={owners}
            picked={who}
            closeHref={here}
            context={
              <p className={s.dlgCtx}>
                In the drawer now <b>{peso(drawer.expected)}</b>
              </p>
            }
          />
        </Dialog>
      )}
      {adjusting && (
        <Dialog title={`Adjust ${adjusting.name.split(' ')[0]}’s balance`} closeHref={here} hint="Starting balances and corrections. No money moves.">
          <AdjustAdvanceForm
            key={adjusting.staffId}
            staffId={adjusting.staffId}
            closeHref={here}
            context={
              <p className={s.dlgCtx}>
                {adjusting.name.split(' ')[0]} owes <b>{peso(adjusting.balance)}</b>
              </p>
            }
          />
        </Dialog>
      )}
    </StaffPage>
  );
}
