import Link from 'next/link';
import { peso } from '@/domain/money';
import { getAddOnSettings } from '@/modules/catalog';
import { hasOwnerPin } from '@/modules/identity';
import { requireOwner } from '@/server/session';
import { FeeForm, PinForm } from './setup-forms';
import { Dialog, s, SetupPage, t, u } from './setup-ui';

const PATH = '/admin/settings';

/** The add-on fee table and the owner's shop-tablet PIN; both change in a dialog. */
export default async function GeneralPage({ searchParams }: { searchParams: Promise<{ do?: string }> }) {
  const { db, actor } = await requireOwner();
  const q = await searchParams;
  const [addOn, pinSet] = await Promise.all([getAddOnSettings(db), actor.kind === 'owner' ? hasOwnerPin(db, actor.ownerId) : false]);
  const b = addOn.brackets;
  const range = (i: number) => (b[i + 1] ? `${b[i].fromKg} – under ${b[i + 1].fromKg} kg` : `${b[i].fromKg} kg and up`);

  return (
    <SetupPage current={PATH} sub="The add-on fee and your shop-tablet PIN">
      <div className={u.cols}>
        <section className={s.card} aria-labelledby="fee-h">
          <div className={u.cardhead}>
            <div>
              <h2 className={t.h2} id="fee-h">
                Add-on fee <small>customers see “{addOn.label}”</small>
              </h2>
              <p>Added to every order by its total kilos. Vouchers never discount it. Changes apply to new orders only.</p>
            </div>
            <Link href={`${PATH}?do=fee`} scroll={false} className={`${t.mini} ${t.miniGhost}`}>
              Edit fee table
            </Link>
          </div>
          <div>
            <div className={`${s.thead} ${u.theadB}`} aria-hidden="true">
              <span>Order weight</span>
              <span className={s.r}>Fee</span>
            </div>
            {b.length ? (
              <div className={u.brk}>
                {b.map((x, i) => (
                  <div key={x.fromKg} className={u.brow2}>
                    <span>{range(i)}</span>
                    <b>{peso(x.fee)}</b>
                  </div>
                ))}
              </div>
            ) : (
              <p className={s.empty}>No add-on fee: orders pay their services only.</p>
            )}
          </div>
        </section>
        <section className={s.card} aria-labelledby="pin-h">
          <h2 className={t.h2} id="pin-h">
            Your shop-tablet PIN
          </h2>
          <p className={`${s.hint} ${u.hint14}`}>On the shop tablet, tap your name and enter this PIN to unlock owner-only counter actions such as voids. Owner pages still need your login.</p>
          <div className={u.pinrow}>
            <span className={`${s.pill} ${pinSet ? s.pillOk : s.pillWarn}`}>{pinSet ? 'PIN set' : 'No PIN yet'}</span>
            <Link href={`${PATH}?do=pin`} scroll={false} className={`${t.mini} ${t.miniGhost}`}>
              {pinSet ? 'Change PIN' : 'Set a PIN'}
            </Link>
          </div>
        </section>
      </div>

      {q.do === 'fee' && (
        <Dialog title="Add-on fee" closeHref={PATH}>
          <FeeForm initial={addOn} closeHref={PATH} />
        </Dialog>
      )}
      {q.do === 'pin' && (
        <Dialog title={pinSet ? 'Change your PIN' : 'Set your PIN'} closeHref={PATH}>
          <PinForm closeHref={PATH} />
        </Dialog>
      )}
    </SetupPage>
  );
}
