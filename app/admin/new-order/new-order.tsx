'use client';
// The counter's new order on an owner's dashboard: the same steps, against the shop's records, with no printing.
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { NewOrderFlow, type IntakePlace } from '../../counter/new/new-order-flow';
import { checkVoucherAction, placeOrderAction, searchCustomersAction } from '../order-actions';

type Props = Omit<React.ComponentProps<typeof NewOrderFlow>, 'place'>;

export function AdminNewOrder(props: Props) {
  const router = useRouter();
  const place = useMemo<IntakePlace>(
    () => ({
      placeOrder: placeOrderAction,
      checkVoucher: checkVoucherAction,
      searchCustomers: searchCustomersAction,
      navigate: (href, opts) => (opts?.replace ? router.replace(href) : router.push(href)),
      home: '/admin',
      // Change isn't stored on the order, so the saved state is told.
      savedHref: (r) => `/admin/new-order?saved=${r.orderId}${r.change ? `&change=${r.change}` : ''}`,
    }),
    [router],
  );
  // On the counter the flow fills the screen; here it takes the height it needs, under the dashboard's header.
  return (
    <div className="[--counter-h:auto]">
      <NewOrderFlow place={place} {...props} />
    </div>
  );
}
