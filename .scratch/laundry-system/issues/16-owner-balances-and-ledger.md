# 16 — Owner balances and the ledger

**What to build:** Each owner's balance is derived from what they paid for the shop (expenses, cash advances, later payroll) minus remittances and GCash payments received into their GCash account, plus adjustments, and is shown as "Shop owes Jake ₱X" or "Jake owes the shop ₱X". Owners also get the ledger: one dated list of every payment, refund, expense, remittance, adjustment, cash advance and payroll payout, filterable and exportable to Excel.

**Blocked by:** 10, 11

**Status:** ready-for-agent

- [ ] An owner-paid expense raises that owner's balance; a remittance or a GCash payment into their account lowers it.
- [ ] Balances read "Shop owes …" / "… owes the shop", never a bare minus sign.
- [ ] Owner-paid cash advances (ticket 15) count toward the owner's balance.
- [ ] The ledger lists every money movement by date with filters, and exports to Excel.
- [ ] Seam-1 tests reproduce a month of workbook-style movements and check the balance.
