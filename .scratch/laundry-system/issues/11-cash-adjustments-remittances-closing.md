# 11 — Cash: adjustments, remittances, GCash owner, blind cash closing

**What to build:** Owners enter adjustments with a reason (how starting figures and corrections enter the system), record remittances (cash or GCash handed to an owner), and set which owner the shop's GCash account belongs to. The system computes expected drawer cash from adjustments, cash payments, cash refunds, GCash-overpayment change, shop-cash expenses and cash remittances. At closing, staff do a blind count on the tablet (enter counted → confirm, never seeing the expected amount) and then see matches / over ₱X / short ₱X. Owners see each day's expected, counted, difference and who counted. GCash is tracked separately from the drawer.

**Blocked by:** 05, 10

**Status:** ready-for-agent

- [ ] Prototype case: ₱2,000 adjustment + ₱322 cash order + ₱211 GCash order − ₱635 shop expense → expected ₱1,687; counting ₱1,677 reports short ₱10.
- [ ] The close-cash screen never shows the expected amount before confirming.
- [ ] Remittances and adjustments require an owner; adjustments require a reason.
- [ ] Owners see a list of cash closings and today's GCash total separately.
- [ ] Seam-1 tests port the prototype's "Cash closing" walkthrough.
