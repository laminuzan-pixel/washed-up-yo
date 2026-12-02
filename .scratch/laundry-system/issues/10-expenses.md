# 10 — Expenses

**What to build:** Expense categories grouped into Salaries, Utilities, Capital expenditures, Inventories, Supplies and Other / SGA, seeded from the workbook's summary sheet and editable by owners. On the tablet, staff record expenses paid from shop cash in 2 steps (what for, amount, optional OR / invoice no.); attempts to record an expense an owner paid are refused unless the active person is that owner. In admin, owners record any expense: category, amount, paid from (shop cash, Jake, Erica), method, supplier, OR / invoice no. Without an OR / invoice no. the expense saves with a warning and is flagged. Customer compensation is an expense category. The month comes from the expense's date.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Seeded categories and groups match the workbook's summary sheet; owners can add, rename and regroup.
- [ ] A staff shop-cash expense is 2 steps; "Plastic ₱635, no OR" saves with the missing-OR warning.
- [ ] A staff attempt to record an expense Jake paid is refused, with the error under "Paid from".
- [ ] Owners can record expenses paid by either owner or shop cash, with supplier and OR / invoice no.
- [ ] An owner expense list filters by date range, category, group, paid from and missing OR.
- [ ] Seam-1 tests cover permissions, the warning and month-from-date.
