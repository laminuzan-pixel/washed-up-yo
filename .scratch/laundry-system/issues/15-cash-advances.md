# 15 — Cash advances

**What to build:** An owner gives a staff member a cash advance, paid from shop cash (reducing expected drawer cash) or by an owner (adding to that owner's balance once ticket 16 lands). It adds to the staff member's advance balance and is never an expense (ADR 0005). Owners see each staff member's advance balance and history; an adjustment can set a starting advance balance.

**Blocked by:** 02, 11

**Status:** ready-for-agent

- [ ] Giving an advance from shop cash lowers expected drawer cash by that amount.
- [ ] Advances don't appear in expense totals or expense reports.
- [ ] Each staff member's advance balance is shown and adjustable with a reason.
- [ ] Seam-1 tests cover the drawer effect, the balance and the not-an-expense rule.
