import { notFound, redirect } from 'next/navigation';
import { getAddOnSettings } from '@/modules/catalog';
import { getOrder } from '@/modules/orders';
import { counterCtx, currentDevice } from '@/server/device';
import { requireOwner } from '@/server/session';
import { ReceiptSlip } from '../../counter/receipt/receipt-slip';
import { ReceiptView } from '../../counter/receipt/[id]/receipt-view';

/** The owners' reprint of the claim slip and bag tag (Print order summary). Outside /counter, whose layout admits only the shop tablet. */
export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  // The shop device prints for its active person; an owner can also print from their own login.
  let ctx = await counterCtx();
  if (!ctx && (await currentDevice())) redirect(`/counter?v=receipt&id=${(await params).id}`);
  ctx ??= await requireOwner();
  const back = ctx.actor.deviceId ? { href: '/counter', label: 'Back to board' } : { href: '/admin/orders', label: 'Back to orders' };
  const o = await getOrder(ctx.db, (await params).id);
  if (!o) notFound();
  const { label } = await getAddOnSettings(ctx.db);

  return (
    <ReceiptView back={back} auto={(await searchParams).print === '1'} order={o} addOnLabel={label}>
      <ReceiptSlip order={o} addOnLabel={label} preview />
    </ReceiptView>
  );
}
