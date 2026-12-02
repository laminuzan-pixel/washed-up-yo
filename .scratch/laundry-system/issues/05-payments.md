# 05 — Payments

**What to build:** Staff take Cash or GCash at drop-off (step 3 of a new order) or later from the order panel ("Take payment", 2 steps). An empty amount means the full balance. More than due records only the amount due and shows the change to hand back in cash; less than due is a partial payment. A GCash payment above the amount due records the full GCash received and a cash movement paying the change out of the drawer. Payment status (Unpaid / Partial / Paid) is derived, never stored. Payment commands lock the order row and carry an idempotency key so a double tap records once. See spec: Payment rules.

From the prototype (change is always handed back in cash):

```js
const amount = Math.min(offered ?? due, due);
const change = offered != null && offered > due ? offered - due : 0;
recordPayment({ order, method, amount });
if (change && method === 'gcash') recordCashMovement({ kind: 'gcash_change', gcash: +change, cash: -change });
```

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] New order step 3 offers Cash, GCash and Pay on pickup, with an "Amount received" field for Cash and GCash, a live change preview and a partial-payment notice.
- [ ] Take payment from the order panel is 2 steps and shows a summary before saving.
- [ ] ₱1,000 cash on a ₱719 order records ₱719 and shows ₱281 change.
- [ ] ₱100 GCash on ₱65 due records ₱65, plus ₱35 GCash in and ₱35 cash out of the drawer.
- [ ] Payment status on cards and the panel updates from payments.
- [ ] Payments on fully paid or voided orders are refused with a message.
- [ ] Two submissions with the same idempotency key record one payment; two concurrent payments can't overpay the balance.
- [ ] Seam-1 tests cover all of the above.
