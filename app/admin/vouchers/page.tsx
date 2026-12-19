import Link from 'next/link';
import { peso } from '@/domain/money';
import { manilaDay, shortDay } from '@/domain/time';
import { listVouchers } from '@/modules/vouchers';
import { requireOwner } from '@/server/session';
import { hrefWith, Total } from '../money/money-ui';
import { SingleUseForm, VoucherForm, VoucherSwitch } from '../settings/setup-forms';
import { count, Dialog, s, SetupPage, u } from '../settings/setup-ui';

const PATH = '/admin/vouchers';
type V = Awaited<ReturnType<typeof listVouchers>>[number] & { ended: boolean };
const isSingle = (v: V) => v.code.startsWith('ONE-') && v.useLimit === 1;
const SHOW = {
  all: ['Everything', () => true],
  on: ['On', (v: V) => v.active && !v.ended],
  off: ['Off', (v: V) => !v.active],
  ended: ['Ended', (v: V) => v.active && v.ended],
  single: ['Single-use', isSingle],
} as const satisfies Record<string, readonly [string, (v: V) => boolean]>;

/** Every voucher with its rules and use, on ones first. New, single-use and Edit open dialogs. */
export default async function VouchersPage({ searchParams }: { searchParams: Promise<{ show?: string; do?: string; id?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const all = (await listVouchers(db, { from: `${today.slice(0, 7)}-01`, to: today }))
    .map((v) => ({ ...v, ended: !!v.endsOn && v.endsOn < today }))
    .sort((a, b) => Number(b.active) - Number(a.active) || b.uses - a.uses || a.code.localeCompare(b.code));
  const show = (q.show && q.show in SHOW ? q.show : 'all') as keyof typeof SHOW;
  const vouchers = all.filter(SHOW[show][1]);
  const here = hrefWith(PATH, { show: show === 'all' ? undefined : show });
  const withDo = (more: Record<string, string>) => hrefWith(PATH, { show: show === 'all' ? undefined : show, ...more });
  const editing = q.do === 'edit' ? all.find((v) => v.id === q.id) : undefined;
  const usedIn = all.reduce((n, v) => n + v.usesIn, 0);

  const rules = (v: V) =>
    [
      v.minimumServices ? `min ${peso(v.minimumServices)} order` : '',
      v.oncePerCustomer ? 'once per customer' : '',
      v.useLimit ? `${count(v.useLimit, 'use')} total` : '',
      v.endsOn ? `${v.ended ? 'ended' : 'until'} ${shortDay(v.endsOn)}` : '',
    ]
      .filter(Boolean)
      .join(' · ') || 'No limits';

  return (
    <SetupPage
      current={PATH}
      sub="Discount codes customers give at the counter"
      actions={
        <>
          <Link href={withDo({ do: 'new' })} scroll={false} className={`${s.btn} ${s.primary}`}>
            New voucher
          </Link>
          <Link href={withDo({ do: 'single' })} scroll={false} className={s.btn}>
            Single-use voucher
          </Link>
        </>
      }
    >
      <section className={s.card} aria-label="Vouchers">
        <div className={s.totals}>
          <Total label="Vouchers on" value={String(all.filter(SHOW.on[1]).length)} note={`${all.filter((v) => SHOW.on[1](v) && isSingle(v)).length} single-use`} />
          <Total label="Used this month" value={String(usedIn)} note={`on ${count(usedIn, 'order')}`} />
          <Total label="Given this month" value={peso(all.reduce((n, v) => n + v.givenIn, 0))} note="off order totals, add-on fee included" />
        </div>
        <div className={s.chips} role="group" aria-label="Show vouchers">
          {(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((k) => (
            <Link key={k} href={hrefWith(PATH, { show: k === 'all' ? undefined : k })} replace scroll={false} className={s.chip} aria-pressed={show === k}>
              {SHOW[k][0]} · {all.filter(SHOW[k][1]).length}
            </Link>
          ))}
        </div>
        <div>
          <div className={`${s.thead} ${u.theadV}`} aria-hidden="true">
            <span>Code</span>
            <span>Discount</span>
            <span>Rules</span>
            <span className={s.r}>Uses</span>
            <span className={s.r}>Given</span>
            <span>Status</span>
            <span />
          </div>
          {vouchers.map((v) => (
            <div key={v.id} className={u.vrow}>
              <span className={u.vCode}>
                <span className={u.code}>{v.code}</span>
                <small>{isSingle(v) ? `Single-use · ${v.note ?? ''}` : (v.note ?? '')}</small>
              </span>
              <span className={u.vDisc}>{v.kind === 'fixed' ? `${peso(v.value)} off` : `${v.value}% off`}</span>
              <span className={u.vRules}>{rules(v)}</span>
              <span className={u.vUses}>
                {v.useLimit ? `${v.uses} of ${v.useLimit}` : v.uses}
                <small>{peso(v.given)} given</small>
              </span>
              <span className={u.vGiven}>{peso(v.given)}</span>
              <span className={u.vStatus}>
                <span className={`${s.pill} ${v.active && !v.ended ? s.pillOk : ''}`}>{!v.active ? 'Off' : v.ended ? 'Ended' : 'On'}</span>
              </span>
              <span className={u.vActs}>
                <Link className={s.link} href={withDo({ do: 'edit', id: v.id })} scroll={false}>
                  Edit
                </Link>
                <VoucherSwitch id={v.id} active={v.active} />
              </span>
            </div>
          ))}
          {vouchers.length === 0 && <p className={s.empty}>{all.length ? 'No vouchers of that kind.' : 'No vouchers yet.'}</p>}
        </div>
        <p className={s.hint}>One voucher per order. Vouchers discount the whole order, add-on fee included.</p>
      </section>

      {q.do === 'new' && (
        <Dialog title="New voucher" closeHref={here}>
          <VoucherForm closeHref={here} />
        </Dialog>
      )}
      {editing && (
        <Dialog title={`Edit ${editing.code}`} closeHref={here}>
          <VoucherForm key={editing.id} voucher={editing} closeHref={here} />
        </Dialog>
      )}
      {q.do === 'single' && (
        <Dialog title="Single-use voucher" closeHref={here} hint="A one-time code for one customer, say to make up for a problem. It works once, then turns off.">
          <SingleUseForm closeHref={here} />
        </Dialog>
      )}
    </SetupPage>
  );
}
