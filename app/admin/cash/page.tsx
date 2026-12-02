import Link from 'next/link';
import { peso } from '@/domain/money';
import { addDays, manilaDay, shortDay } from '@/domain/time';
import { drawerFor, listClosings } from '@/modules/cash';
import { listOwners } from '@/modules/identity';
import { gcashOwner, moneyMoves } from '@/modules/ledger';
import { requireOwner } from '@/server/session';
import { dayLabel, missingOrCount, MoneyPage, plural, s, signed } from '../money/money-ui';
import { Dialog } from '../staff/staff-ui';
import { AdjustmentForm, GcashOwnerForm, RecountForm, RemittanceForm } from './cash-forms';

const PATH = '/admin/cash';
const DIALOGS = {
  remit: { title: 'Record a remittance', hint: 'Cash or GCash the shop hands to an owner. It counts towards their balance.' },
  adjust: { title: 'Adjustment', hint: 'Starting figures and corrections. Customer balances and staff advances are adjusted on their own pages.' },
  gcash: { title: 'Shop GCash account', hint: 'GCash payments count towards the balance of the owner whose phone has the shop GCash.' },
};

/** Where the cash and GCash are now, with remittances and adjustments in dialogs and every cash closing below. */
export default async function CashPage({ searchParams }: { searchParams: Promise<{ do?: string; day?: string }> }) {
  const { db, now } = await requireOwner();
  const { do: open, day: recountDay } = await searchParams;
  const today = manilaDay(now);
  const [drawer, closings, owners, gOwner, todayMoves, missing] = await Promise.all([
    drawerFor(db, now),
    listClosings(db, 30),
    listOwners(db),
    gcashOwner(db),
    moneyMoves(db, { from: today, to: today }),
    missingOrCount(db, today),
  ]);
  const gName = owners.find((o) => o.id === gOwner)?.name;
  // The count the expected drawer starts from: the latest one, today's included.
  const last = closings[0];
  const gPays = todayMoves.filter((m) => m.kind === 'payment' && m.gcash > 0).length;
  const gChange = todayMoves.filter((m) => m.kind === 'gcash_change').length;
  const short = closings.filter((c) => c.difference < 0).length;
  const over = closings.filter((c) => c.difference > 0).length;
  const recount = open === 'recount' ? closings.find((c) => c.businessDay === recountDay) : undefined;
  const dialog = recount
    ? { title: `Fix the count for ${dayLabel(recount.businessDay)}`, hint: `Expected ${peso(recount.expected)}. The next day's closing moves by the same amount.` }
    : open && open in DIALOGS
      ? DIALOGS[open as keyof typeof DIALOGS]
      : null;
  const context = (
    <p className={s.dlgCtx}>
      In the drawer now <b>{peso(drawer.expected)}</b> · Shop GCash <b>{peso(drawer.gcashTotal)}</b>
    </p>
  );

  return (
    <MoneyPage
      current={PATH}
      sub="Where the cash and GCash are right now"
      missing={missing}
      actions={
        <>
          <Link href={`${PATH}?do=remit`} scroll={false} className={`${s.btn} ${s.primary}`}>
            Record a remittance
          </Link>
          <Link href={`${PATH}?do=adjust`} scroll={false} className={s.btn}>
            Adjustment
          </Link>
          <a className={s.btn} href={`/admin/export?${new URLSearchParams({ report: 'closings', from: addDays(today, -89), to: today })}`}>
            Export closings
          </a>
        </>
      }
    >
      <div className={s.accts}>
        <section className={`${s.card} ${s.acct}`} aria-label="Drawer">
          <p className={s.eyebrow}>Drawer, expected now</p>
          <p className={s.big}>{peso(drawer.expected)}</p>
          <div className={s.acctFoot}>
            {last ? (
              <span>
                Counted {peso(last.counted)} at {last.businessDay === today ? 'today’s' : `the ${shortDay(last.businessDay)}`} closing
                {drawer.expected !== last.counted && (
                  <>
                    {' · '}
                    <span className={`${s.nw} ${drawer.expected > last.counted ? s.in : ''}`}>{signed(drawer.expected - last.counted)}</span> since
                  </>
                )}
              </span>
            ) : (
              'No cash closing yet'
            )}
          </div>
        </section>
        <section className={`${s.card} ${s.acct}`} aria-label="Shop GCash">
          <p className={s.eyebrow}>Shop GCash</p>
          <p className={s.big}>{peso(drawer.gcashTotal)}</p>
          <div className={s.acctFoot}>
            {gName ? <>On {gName}’s GCash</> : <span className={s.acctWarn}>Not set yet: GCash payments don’t count towards any owner’s balance</span>}
            <Link className={s.link} href={`${PATH}?do=gcash`} scroll={false}>
              {gName ? 'Change' : 'Set it'}
            </Link>
          </div>
        </section>
        <section className={`${s.card} ${s.acct}`} aria-label="GCash today">
          <p className={s.eyebrow}>GCash in today</p>
          <p className={s.big}>{peso(drawer.gcashToday)}</p>
          <div className={s.acctFoot}>{gPays || gChange ? [gPays && plural(gPays, 'payment'), gChange && `${gChange} change sent back`].filter(Boolean).join(', ') : 'Nothing yet today'}</div>
        </section>
      </div>

      <section className={s.card} aria-labelledby="close-h">
        <h2 className={s.cardTitle} id="close-h">
          Cash closings
          {closings.length > 0 && (
            <span className={s.sub} style={{ fontSize: 14 }}>
              {short} short, {over} over in the last {plural(closings.length, 'day')}
            </span>
          )}
        </h2>
        {closings.length === 0 ? (
          <p className={s.empty}>No cash closings yet. Staff close cash on the tablet at the end of the day.</p>
        ) : (
          <div>
            <div className={`${s.thead} ${s.theadC}`} aria-hidden="true">
              <span>Day</span>
              <span className={s.r}>Expected</span>
              <span className={s.r}>Counted</span>
              <span className={s.r}>Difference</span>
              <span>Counted by</span>
            </div>
            {closings.map((c) => (
              <div key={c.id} className={s.crow}>
                <span className={s.cDay}>{dayLabel(c.businessDay)}</span>
                <span className={s.cExp}>
                  <span className={s.lbl}>Expected</span>
                  {peso(c.expected)}
                </span>
                <span className={s.cCnt}>
                  <span className={s.lbl}>Counted</span>
                  {peso(c.counted)}
                </span>
                <span className={s.cDiff}>
                  <span className={`${s.pill} ${c.difference === 0 ? s.pillOk : c.difference < 0 ? s.pillBad : s.pillWarn}`}>
                    {c.difference === 0 ? 'Matches' : `${c.difference > 0 ? 'Over' : 'Short'} ${peso(Math.abs(c.difference))}`}
                  </span>
                </span>
                <span className={s.cBy}>
                  {c.by}{' '}
                  <Link href={`${PATH}?do=recount&day=${c.businessDay}`} scroll={false} className="font-semibold text-soap underline-offset-2 hover:underline">
                    Fix count
                  </Link>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {dialog && (
        <Dialog title={dialog.title} closeHref={PATH} hint={dialog.hint}>
          {open === 'remit' && <RemittanceForm owners={owners} closeHref={PATH} context={context} />}
          {open === 'adjust' && <AdjustmentForm owners={owners} closeHref={PATH} context={context} />}
          {recount && <RecountForm day={recount.businessDay} counted={recount.counted} closeHref={PATH} context={null} />}
          {open === 'gcash' && <GcashOwnerForm owners={owners} current={gOwner} closeHref={PATH} context={null} />}
        </Dialog>
      )}
    </MoneyPage>
  );
}
