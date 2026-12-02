import Link from 'next/link';
import { peso } from '@/domain/money';
import { addDays, daysBetween, manilaDay, payPeriod } from '@/domain/time';
import { listOwners } from '@/modules/identity';
import { advanceBalances, getPayroll, listPayrolls } from '@/modules/payroll';
import { requireOwner } from '@/server/session';
import { Avatar } from '../customers/avatar';
import { dayLabel, Total } from '../money/money-ui';
import { PrintOnOpen } from '../../counter/receipt/[id]/print-on-open';
import { ApproveRun, GenerateForm, LineForm, PayRun, PeriodSelect } from '../staff/staff-forms';
import { Dialog, hm, periodLabel, s, staffCounts, StaffPage, t } from '../staff/staff-ui';

const PATH = '/admin/payroll';
const STATUS = { draft: 'Draft', approved: 'Approved', paid: 'Paid' } as const;
/** "+₱84.38" / "−₱42.19", or a dash for zero. */
const signed = (c: number) => (c ? `${c > 0 ? '+' : '−'}${peso(Math.abs(c))}` : '—');
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
/** ["Rina Dela Cruz", "Joel Manalo"] → "Rina’s and Joel’s balances"; three or more → "the staff balances". */
const balancesOf = (names: string[]) => {
  const f = names.map((n) => `${n.split(' ')[0]}’s`);
  return f.length === 0 ? 'nobody’s balance' : f.length === 1 ? `${f[0]} balance` : f.length === 2 ? `${f[0]} and ${f[1]} balances` : 'the staff balances';
};

/** One payroll at a time: every line in a row, totals, then the next step (approve, then record the payout). */
export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ run?: string; do?: string; id?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const [runs, owners, balances, counts] = await Promise.all([listPayrolls(db), listOwners(db), advanceBalances(db), staffCounts(db, now)]);
  const run = await getPayroll(db, q.run ?? runs[0]?.id ?? '');
  const here = run && run.id !== runs[0]?.id ? `${PATH}?run=${run.id}` : PATH;
  const withDo = (more: string) => `${here}${here.includes('?') ? '&' : '?'}${more}`;
  const owed = new Map(balances.map((b) => [b.staffId, b.balance]));
  const editing = run?.status === 'draft' && q.do === 'line' ? run.lines.find((l) => l.id === q.id) : undefined;

  const soon = (day: string) => (['today', 'tomorrow'] as const)[daysBetween(today, day)];
  /** "by tomorrow", or "was due Fri, Nov 20" once the pay date has passed. */
  const byWhen = (day: string) => {
    const n = daysBetween(today, day);
    return n < 0 ? `was due ${dayLabel(day)}` : `by ${soon(day) ?? dayLabel(day)}`;
  };
  const draft = runs.find((r) => r.status === 'draft');
  const deductions = run?.lines.reduce((n, l) => n + l.advanceDeduction, 0) ?? 0;
  const days = run?.lines.reduce((n, l) => n + l.days, 0) ?? 0;

  return (
    <StaffPage
      current={PATH}
      sub="Paid twice a month: 1st–15th on the 20th, 16th–end on the 5th"
      warn={draft ? `${periodLabel(draft.periodStart, draft.periodEnd)} to approve, ${byWhen(draft.payDate)}` : undefined}
      counts={counts}
      actions={
        <>
          <Link href={withDo('do=generate')} scroll={false} className={s.btn}>
            Generate a payroll
          </Link>
          {run && (
            <a className={s.btn} href={`/admin/export?${new URLSearchParams({ report: 'payroll', from: run.periodStart, to: run.periodStart })}`}>
              Export to Excel
            </a>
          )}
        </>
      }
    >
      {runs.length > 0 && (
        <div className="no-print">
          <PeriodSelect
            value={run?.id ?? ''}
            options={runs.map((r) => ({ value: r.id, label: `${periodLabel(r.periodStart, r.periodEnd)} · ${STATUS[r.status]}`, href: r.id === runs[0].id ? PATH : `${PATH}?run=${r.id}` }))}
          />
        </div>
      )}

      {!run ? (
        <section className={s.card}>
          <p className={s.empty}>No payrolls yet. Generate one when a pay period ends; it’s built from attendance.</p>
        </section>
      ) : (
        <section className={`${s.card} print:hidden`} aria-labelledby="run-h">
          <div className={t.runbar}>
            <h2 className={t.h2} id="run-h">
              {periodLabel(run.periodStart, run.periodEnd, true)} <span className={`${s.pill} ${run.status === 'draft' ? t.pillDraft : run.status === 'paid' ? s.pillOk : ''}`}>{STATUS[run.status]}</span>{' '}
              <small>{run.status === 'paid' ? `Paid ${dayLabel(run.paidDay!)} from ${run.paidFromName}` : `Pays ${dayLabel(run.payDate)}${soon(run.payDate) ? ` · ${soon(run.payDate)}` : ''}`}</small>
            </h2>
            <PrintOnOpen auto={false} label="Print payslips" className={`no-print ${s.link} ${t.linkBtn}`} />
          </div>
          <div className={s.totals}>
            <Total label="Gross" value={peso(run.gross)} note={`${people(run.lines.length)} · ${days} ${days === 1 ? 'day' : 'days'}`} />
            <Total
              label="Advance deductions"
              value={deductions ? `−${peso(deductions)}` : peso(0)}
              note={
                run.lines
                  .filter((l) => l.advanceDeduction)
                  .map((l) => `${l.name.split(' ')[0]} ${peso(l.advanceDeduction)}`)
                  .join(' · ') || 'none'
              }
            />
            <Total label={run.status === 'paid' ? 'Net paid' : 'Net to pay'} value={peso(run.net)} note={run.status === 'paid' ? `on ${dayLabel(run.paidDay!)}` : byWhen(run.payDate)} warn={run.status !== 'paid'} />
          </div>

          <div>
            <div className={`${s.thead} ${t.theadP}`} aria-hidden="true">
              <span>Name</span>
              <span className={s.r}>Days</span>
              <span className={s.r}>Basic</span>
              <span className={s.r}>Allowance</span>
              <span className={s.r}>Overtime</span>
              <span className={s.r}>Undertime</span>
              <span className={s.r}>Adjustment</span>
              <span className={s.r}>Gross</span>
              <span className={s.r}>Advance</span>
              <span className={s.r}>Net</span>
              <span />
            </div>
            {run.lines.map((l) => (
              <div key={l.id} className={t.prow}>
                <span className={`${t.pWho} ${t.who}`}>
                  <Avatar id={l.staffId} name={l.name} owes={false} small />
                  <span>
                    <b>{l.name}</b>
                    <small>{l.days ? `${peso(l.basic / l.days)} a day` : 'no days worked'}</small>
                  </span>
                </span>
                <span className={t.pDays}>
                  <span className={t.l}>Days</span>
                  {l.days}
                </span>
                <span className={t.pBasic}>
                  <span className={t.l}>Basic</span>
                  {peso(l.basic)}
                </span>
                <span className={t.pAllow}>
                  <span className={t.l}>Allowance</span>
                  {peso(l.allowance)}
                </span>
                <span className={t.pOt}>
                  <span className={t.l}>Overtime</span>
                  {signed(l.overtime)}
                  <span className={t.sub2}>{hm(l.overtimeMinutes)}</span>
                </span>
                <span className={t.pUt}>
                  <span className={t.l}>Undertime</span>
                  {signed(-l.undertime)}
                  <span className={t.sub2}>{hm(l.undertimeMinutes)}</span>
                </span>
                <span className={t.pAdj}>
                  <span className={t.l}>Adjustment</span>
                  {signed(l.adjustment)}
                  <span className={t.sub2}>{l.adjustmentReason}</span>
                </span>
                <span className={t.pGross}>
                  <span className={t.l}>Gross</span>
                  {peso(l.gross)}
                </span>
                <span className={t.pAdv}>
                  <span className={t.l}>Advance</span>
                  {signed(-l.advanceDeduction)}
                  {run.status === 'draft' && <span className={t.sub2}>owes {peso(Math.max(0, owed.get(l.staffId) ?? 0))}</span>}
                </span>
                <span className={t.pNet}>{peso(l.net)}</span>
                <span className={t.pEdit}>
                  {run.status === 'draft' && (
                    <Link href={withDo(`do=line&id=${l.id}`)} scroll={false} className={`${t.mini} ${t.miniGhost}`}>
                      Edit
                    </Link>
                  )}
                </span>
              </div>
            ))}
            {run.lines.length === 0 && <p className={s.empty}>Nobody clocked in during this period.</p>}
            <div className={t.ptot}>
              <p>
                <span>Gross</span>
                <b>{peso(run.gross)}</b>
              </p>
              <p>
                <span>Advance deductions</span>
                <b>{deductions ? `−${peso(deductions)}` : peso(0)}</b>
              </p>
              <p className={t.ptotNet}>
                <span>{run.status === 'paid' ? 'Net paid' : 'Net to pay'}</span>
                <span>{peso(run.net)}</span>
              </p>
            </div>
          </div>

          <div className={t.approve}>
            {run.status === 'draft' && (
              <>
                <p>
                  <b>Check each line, then approve and pay.</b>Lines are final once approved, and the advance deductions come off {balancesOf(run.lines.filter((l) => l.advanceDeduction).map((l) => l.name))}.
                </p>
                <PayRun runId={run.id} net={run.net} owners={owners} approve />
                <ApproveRun runId={run.id} secondary />
              </>
            )}
            {run.status === 'approved' && (
              <>
                <p>
                  <b>Approved. Record the payout on payday.</b>Paying from shop cash lowers the drawer; an owner paying personally adds to their balance.
                </p>
                <PayRun runId={run.id} net={run.net} owners={owners} />
              </>
            )}
            {run.status === 'paid' && (
              <p>
                <b>Paid on {dayLabel(run.paidDay!)} from {run.paidFromName}.</b>This payroll is closed.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Print only: one payslip per person, each on its own page, to hand over with the pay. */}
      {run && (
        <div className="hidden print:block">
          {run.lines.map((l) => (
            <article key={l.id} className="break-after-page p-6 text-[13px] leading-6">
              <h2 className="text-lg font-bold">Washed Up Yo · Payslip</h2>
              <p>
                <b>{l.name}</b> · {periodLabel(run.periodStart, run.periodEnd, true)} · pay date {dayLabel(run.payDate)}
              </p>
              <table className="mt-3 w-full max-w-md">
                <tbody>
                  {[
                    [`Basic (${l.days} ${l.days === 1 ? 'day' : 'days'})`, l.basic],
                    ['Allowance', l.allowance],
                    [`Overtime (${hm(l.overtimeMinutes)})`, l.overtime],
                    [`Undertime (${hm(l.undertimeMinutes)})`, -l.undertime],
                    [`Adjustment${l.adjustmentReason ? `: ${l.adjustmentReason}` : ''}`, l.adjustment],
                    ['Gross pay', l.gross],
                    ['Cash advance deducted', -l.advanceDeduction],
                  ].map(([label, amount]) => (
                    <tr key={label as string}>
                      <td>{label}</td>
                      <td className="text-right tabular-nums">{peso(amount as number)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-black font-bold">
                    <td>Net pay</td>
                    <td className="text-right tabular-nums">{peso(l.net)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-10">Received by: ______________________ &nbsp; Date: __________</p>
            </article>
          ))}
        </div>
      )}

      {q.do === 'generate' && (
        <Dialog
          title="Generate a payroll"
          closeHref={here}
          hint="Pick a pay period that has ended. Built from attendance: days × daily rate, allowance, approved overtime and undertime at the daily rate ÷ 8 per hour, and a suggested deduction of outstanding advances."
        >
          <GenerateForm initial={addDays(payPeriod(today).start, -1)} closeHref={here} />
        </Dialog>
      )}
      {editing && run && (
        <Dialog title={`${editing.name.split(' ')[0]} · ${periodLabel(run.periodStart, run.periodEnd)}`} closeHref={here}>
          <p className={s.dlgCtx}>
            Gross <b>{peso(editing.gross)}</b> · owes <b>{peso(Math.max(0, owed.get(editing.staffId) ?? 0))}</b> in advances · suggested deduction <b>{peso(editing.suggestedDeduction)}</b>
          </p>
          <LineForm key={editing.id} line={editing} closeHref={here} />
        </Dialog>
      )}
    </StaffPage>
  );
}
