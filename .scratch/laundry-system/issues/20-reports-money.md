# 20 — Reports, part 1: money

**What to build:** The Reports area with day / month / custom range filters and Excel export, plus the money reports: gross sales, voucher discounts and net sales together; sales vs expenses trend and profit by month; cash vs GCash collected over time; expenses by group and category. Charts use Recharts; this ticket sets up the chart, filter and export building blocks later report tickets reuse.

**Blocked by:** 05, 07, 10

**Status:** ready-for-agent

- [ ] Every report filters by day, month or custom range and exports to Excel.
- [ ] Gross sales − discounts = net sales on every view.
- [ ] Profit by month uses net sales − expenses − gross payroll (payroll appears once ticket 17 lands).
- [ ] Seam-1 tests check each report query against known orders, payments and expenses.
