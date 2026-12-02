import Link from 'next/link';
import { minus, peso } from '@/domain/money';
import { manilaDay } from '@/domain/time';
import { listOwners } from '@/modules/identity';
import { listAllocations } from '@/modules/owners';
import { requireOwner } from '@/server/session';
import { hrefWith } from '../../money/money-ui';
import { ApproveForm, PayProfitForm, RunMonthForm, SharesForm } from '../owner-forms';
import { Dialog, monthName, o, OwnersPage, s, t } from '../owners-ui';

const PATH = '/admin/owners/profit';

/** Each month's profit (payments collected − expenses − gross payroll), its split by shares, approval and payouts. */
export default async function OwnersProfitPage({ searchParams }: { searchParams: Promise<{ do?: string; id?: string; owner?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const [owners, allocations] = await Promise.all([listOwners(db), listAllocations(db)]);
  const lastMonth = (() => {
    const [y, m] = manilaDay(now).split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  })();
  const leftOf = (sh: { amount: number; paid: number }) => Math.max(0, sh.amount - sh.paid);
  const picked = allocations.find((a) => a.id === q.id);
  const paying = picked?.status === 'approved' ? picked.shares.find((sh) => sh.ownerId === q.owner && leftOf(sh) > 0) : undefined;

  return (
    <OwnersPage
      current={PATH}
      sub="Each month’s profit, split by shares, then paid out"
      drafts={allocations.filter((a) => a.status === 'draft').length}
      actions={
        <Link href={hrefWith(PATH, {}, { do: 'run' })} scroll={false} className={`${s.btn} ${s.primary}`}>
          Run a month
        </Link>
      }
    >
      <div className={o.cols}>
        <section className={s.card} aria-labelledby="months-h">
          <h2 className={t.h2} id="months-h">
            Profit by month <small>payments collected − expenses − gross payroll</small>
          </h2>
          <div>
            <div className={`${s.thead} ${o.theadM}`} aria-hidden="true">
              <span>Month</span>
              <span className={s.r}>Collected</span>
              <span className={s.r}>Expenses</span>
              <span className={s.r}>Payroll</span>
              <span className={s.r}>Profit</span>
              <span>Split</span>
              <span>Status</span>
              <span />
            </div>
            {allocations.map((a) => {
              // Every owner with profit left gets a button, so either can be paid first.
              const owing = a.status === 'approved' ? a.shares.filter((sh) => leftOf(sh) > 0) : [];
              const done = a.status === 'approved' && !owing.length;
              return (
                <div key={a.id} className={o.mrow}>
                  <span className={o.mMonth}>{monthName(a.month)}</span>
                  <span className={`${o.mN} ${o.mCol}`}>{peso(a.collected)}</span>
                  <span className={`${o.mN} ${o.mExp}`}>{minus(a.expenses)}</span>
                  <span className={`${o.mN} ${o.mPay}`}>{minus(a.payroll)}</span>
                  <span className={o.mMath}>
                    {peso(a.collected)} in · {peso(a.expenses + a.payroll)} out
                  </span>
                  <span className={o.mProfit}>{peso(a.profit)}</span>
                  <span className={`${o.mSplit} ${o.split}`}>
                    {a.shares.map((sh) => (
                      <span key={sh.ownerId}>
                        <b>{sh.name}</b> {sh.share / 100}% · {peso(sh.amount)} <small>{a.status === 'draft' ? '' : leftOf(sh) > 0 ? `${peso(leftOf(sh))} left` : 'paid'}</small>
                      </span>
                    ))}
                  </span>
                  <span className={o.mStatus}>
                    <span className={`${s.pill} ${a.status === 'draft' ? t.pillDraft : owing.length ? o.pillInfo : s.pillOk}`}>{a.status === 'draft' ? 'Draft' : owing.length ? 'Paying out' : 'Paid out'}</span>
                  </span>
                  <span className={o.mAct}>
                    {a.status === 'draft' && (
                      <Link href={hrefWith(PATH, {}, { do: 'approve', id: a.id })} scroll={false} className={t.mini}>
                        Approve {monthName(a.month, false)}
                      </Link>
                    )}
                    {owing.map((sh) => (
                      <Link key={sh.ownerId} href={hrefWith(PATH, {}, { do: 'pay', id: a.id, owner: sh.ownerId })} scroll={false} className={`${t.mini} ${t.miniGhost}`}>
                        Pay {sh.name} {peso(leftOf(sh))}
                      </Link>
                    ))}
                    {done && <span className={s.none}>Nothing left to pay</span>}
                  </span>
                </div>
              );
            })}
            {allocations.length === 0 && <p className={s.empty}>No months yet. Run last month once it has ended.</p>}
          </div>
          <p className={s.hint}>A draft keeps up with new payments, expenses and payroll. Approve it once the month has ended and its payrolls are approved; then the split is final, the month is closed to changes, and payouts can be recorded.</p>
        </section>

        <section className={s.card} aria-labelledby="shares-h">
          <div className={o.shareHead}>
            <h2 className={t.h2} id="shares-h">
              Profit shares
            </h2>
            <Link href={hrefWith(PATH, {}, { do: 'shares' })} scroll={false} className={`${t.mini} ${t.miniGhost}`}>
              Edit shares
            </Link>
          </div>
          {owners.map((x, i) => (
            <div key={x.id} className={o.share}>
              <span>{x.name}</span>
              <span className={o.bar}>
                <i className={i % 2 ? o.c2 : o.c1} style={{ width: `${x.profitShare / 100}%` }} />
              </span>
              <span>{x.profitShare / 100}%</span>
            </div>
          ))}
          <p className={s.hint}>Approved months keep the split they were approved with.</p>
        </section>
      </div>

      {q.do === 'run' && (
        <Dialog title="Run a month" closeHref={PATH}>
          <RunMonthForm initial={lastMonth} months={allocations.map((a) => ({ month: a.month, status: a.status }))} closeHref={PATH} />
        </Dialog>
      )}
      {q.do === 'approve' && picked?.status === 'draft' && (
        <Dialog title={`Approve ${monthName(picked.month)}?`} closeHref={PATH}>
          <ApproveForm allocationId={picked.id} month={picked.month} closeHref={PATH}>
            <p className={`${s.hint} ${o.hint15}`}>The figures and split become final, and nothing dated in this month can be added or changed after this. Then you can record profit payouts.</p>
            <p className={s.dlgCtx}>
              Profit <b>{peso(picked.profit)}</b>
              {picked.shares.map((sh) => (
                <span key={sh.ownerId}>
                  {' · '}
                  {sh.name} {sh.share / 100}% <b>{peso(sh.amount)}</b>
                </span>
              ))}
            </p>
          </ApproveForm>
        </Dialog>
      )}
      {q.do === 'pay' && picked && paying && (
        <Dialog title={`Pay ${paying.name}’s profit`} closeHref={PATH}>
          <p className={s.dlgCtx}>
            {monthName(picked.month)} · share <b>{peso(paying.amount)}</b> · paid <b>{peso(paying.paid)}</b> · left <b>{peso(leftOf(paying))}</b>
          </p>
          <PayProfitForm key={`${picked.id}-${paying.ownerId}`} allocationId={picked.id} ownerId={paying.ownerId} left={leftOf(paying)} closeHref={PATH} />
        </Dialog>
      )}
      {q.do === 'shares' && (
        <Dialog title="Profit shares" closeHref={PATH}>
          <SharesForm owners={owners} closeHref={PATH} />
        </Dialog>
      )}
    </OwnersPage>
  );
}
