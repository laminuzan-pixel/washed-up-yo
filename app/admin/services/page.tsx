import Link from 'next/link';
import { peso } from '@/domain/money';
import { manilaDay } from '@/domain/time';
import { listServices, serviceOrders } from '@/modules/catalog';
import { requireOwner } from '@/server/session';
import { Total } from '../money/money-ui';
import { ServiceForm } from '../settings/setup-forms';
import { count, Dialog, monthSoFar, s, SetupPage, t, u } from '../settings/setup-ui';

const PATH = '/admin/services';

/** The price list: services on first, most used first, with this month's orders. Add and Edit open a dialog. */
export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ do?: string; id?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const [all, usage] = await Promise.all([listServices(db), serviceOrders(db, { from: `${today.slice(0, 7)}-01`, to: today })]);
  const used = (id: string) => usage.byService.get(id) ?? 0;
  const services = [...all].sort((a, b) => Number(b.active) - Number(a.active) || used(b.id) - used(a.id) || a.name.localeCompare(b.name));
  const on = services.filter((x) => x.active).length;
  const top = services[0] && used(services[0].id) ? services[0] : undefined;
  const editing = q.do === 'edit' ? all.find((x) => x.id === q.id) : undefined;

  return (
    <SetupPage
      current={PATH}
      sub="What the counter can charge for, and at what price"
      actions={
        <Link href={`${PATH}?do=new`} scroll={false} className={`${s.btn} ${s.primary}`}>
          Add a service
        </Link>
      }
    >
      <section className={s.card} aria-label="Services and prices">
        <div className={s.totals}>
          <Total label="Services on" value={String(on)} note={services.length > on ? `${services.length - on} turned off` : 'all on'} />
          <Total label="Orders this month" value={String(usage.orders)} note={monthSoFar(today)} />
          <Total label="Most used" value={top?.name ?? '—'} note={top ? `${count(used(top.id), 'order')}, ${Math.round((used(top.id) / usage.orders) * 100)}%` : 'no orders yet this month'} />
        </div>
        <div>
          <div className={`${s.thead} ${u.theadS}`} aria-hidden="true">
            <span>Service</span>
            <span>Charged per</span>
            <span className={s.r}>Rate</span>
            <span className={s.r}>Minimum</span>
            <span className={s.r}>Orders this month</span>
            <span>Status</span>
            <span />
          </div>
          {services.map((x) => (
            <div key={x.id} className={u.srow}>
              <span className={`${u.sName} ${x.active ? '' : u.isOff}`}>{x.name}</span>
              <span className={u.sPer}>per {x.unit}</span>
              <span className={u.sRate}>
                <span className={t.l}>Rate</span>
                {peso(x.rate)} / {x.unit}
              </span>
              <span className={u.sMin}>
                <span className={t.l}>Minimum</span>
                {x.minimumCharge ? peso(x.minimumCharge) : '—'}
              </span>
              <span className={u.sOrders}>
                <span className={t.l}>This month</span>
                {used(x.id) ? count(used(x.id), 'order') : '—'}
              </span>
              <span className={u.sStatus}>
                <span className={`${s.pill} ${x.active ? s.pillOk : ''}`}>{x.active ? 'On' : 'Off'}</span>
              </span>
              <span className={u.sEdit}>
                <Link className={s.link} href={`${PATH}?do=edit&id=${x.id}`} scroll={false}>
                  Edit
                </Link>
              </span>
            </div>
          ))}
          {services.length === 0 && <p className={s.empty}>No services yet. Add what the counter charges for.</p>}
        </div>
        <p className={s.hint}>Price changes apply to new orders only. A service that’s off stays on old orders but can’t be picked for new ones.</p>
      </section>

      {q.do === 'new' && (
        <Dialog title="Add a service" closeHref={PATH}>
          <ServiceForm closeHref={PATH} />
        </Dialog>
      )}
      {editing && (
        <Dialog title={editing.name} closeHref={PATH}>
          <ServiceForm
            key={editing.id}
            service={editing}
            closeHref={PATH}
            context={
              <p className={s.dlgCtx}>
                New price applies to new orders only. <b>{count(used(editing.id), 'order')}</b> this month used it.
              </p>
            }
          />
        </Dialog>
      )}
    </SetupPage>
  );
}
