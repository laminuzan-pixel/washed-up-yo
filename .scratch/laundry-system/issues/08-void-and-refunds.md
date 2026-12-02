# 08 — Void and refunds

**What to build:** Only an owner can void an order — from the admin order page, or on the tablet after taking over with their owner PIN. A void needs a reason. If the order has payments, the first attempt shows a confirmation with the refund by method (cash from the drawer, GCash) and nothing changes until it's confirmed; the confirmed void writes one refund per method for the full paid amount, marks the order Voided (kept, never deleted), and releases its voucher use. Collected orders can't be voided; the message points to customer compensation (an expense, ticket 10). No partial refunds.

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] Staff attempts are refused with "Only an owner can void orders".
- [ ] A void without a reason is refused with the error under the reason field.
- [ ] Voiding jobel's paid ₱251 cash order asks to confirm a ₱251 cash refund; after confirming, the order is Voided and expected drawer cash drops by ₱251.
- [ ] Voiding a Collected or already Voided order is refused.
- [ ] A voided order's voucher use no longer counts against the customer.
- [ ] Seam-1 tests port the prototype's "Mistakes and voids" walkthrough plus the Collected case.
