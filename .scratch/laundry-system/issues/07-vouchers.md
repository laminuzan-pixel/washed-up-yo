# 07 — Vouchers

**What to build:** Owners create voucher codes — fixed peso or percentage off services, with optional minimum services amount, start and end dates, total use limit and once-per-customer rule — and can switch a voucher off or create a single-use one in 2 steps. At step 3 of a new order, staff type a code and see at once whether it applies and how much it takes off, or why not, under the field. Vouchers never discount the add-on fee; one per order; each use is recorded with order, customer, staff member and pesos taken off. Vouchers are the only discount (no manual discounts).

Check order (from the prototype), first failure is the message: unknown code → switched off → ended → fully used → already used by this customer → below minimum services. Fixed discount = min(value, services); percent = round(services × pct / 100).

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] Owners can create, edit, switch off and list vouchers with their usage.
- [ ] SAVE50 (₱50 off, ₱300 minimum, once per customer): refused on 8 kg Regular (₱240 services); 12 kg Regular = ₱332.00; a second use by the same customer is refused.
- [ ] An ended code and a fully used code each give their own reason.
- [ ] A rejected code blocks saving until the code is cleared; the order then saves without it.
- [ ] Seam-1 tests port the prototype's voucher walkthrough.
