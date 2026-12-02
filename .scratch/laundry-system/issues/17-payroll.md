# 17 — Payroll

**What to build:** Owners set each staff member's daily rate and allowance (per day worked or fixed per payday). For a pay period (1st–15th paid on the 20th; 16th–end paid on the 5th) the system generates a payroll from approved attendance: days worked × daily rate, allowance, approved overtime and undertime at daily rate ÷ 8 per hour, and a suggested deduction of outstanding cash advances (the owner may deduct part). Owners review every line, adjust with a reason, approve, then record the payout once, from shop cash or an owner — updating expected drawer cash or that owner's balance.

**Blocked by:** 14, 15, 16

**Status:** ready-for-agent

- [ ] Workbook case: ₱450 daily rate, 8 days, ₱50/day allowance, 3 h overtime, 5 h undertime → ₱3,600 + ₱400 + ₱168.75 − ₱281.25 = ₱3,887.50 before advances.
- [ ] Advance deductions are suggested and can be reduced; the advance balance drops by what was deducted.
- [ ] Payroll can't be paid before it's approved, and can be paid only once.
- [ ] Reports count gross salary as payroll cost once (advances are not costs).
- [ ] Seam-1 tests cover the calculation, allowance types, advances, approval and payout.
