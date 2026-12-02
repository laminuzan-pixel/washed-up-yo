---
title: WUY Laundry shop management system — v1
labels: [ready-for-agent]
status: open
created: 2026-11-14
---

# WUY Laundry shop management system — v1

Vocabulary follows [CONTEXT.md](../../CONTEXT.md). Decisions follow [docs/adr](../../docs/adr/).

## Problem Statement

WUY Laundry is run by two owners, Jake and Erica, with a handful of counter staff. Everything lives in one Excel workbook: every order is typed into a sales tracker by hand, expenses into a monthly block of columns, remittances into another sheet, salaries into a fourth, and the owners' balances into a fifth that chains formulas across all of them.

From the owners' side this means:

- Nobody can tell at a glance which laundry is ready, which customers still owe money, or how much cash should be in the drawer right now.
- The PAID / UNPAID column can't be trusted (2,115 rows say UNPAID, 112 say PAID, even where a payment date exists), so chasing unpaid balances is guesswork.
- Customers are free-text names with duplicates ("glong" and "glong "), and nobody records a phone number.
- The same cash advance is counted as an expense and again as a salary deduction, so costs are overstated.
- Formulas silently break (monthly totals summing the wrong cell, a month's bills typed into the previous month's block), so the profit the owners split each month is unreliable.
- There is no record of which staff member took an order or a payment when the drawer comes up short.
- Supplier receipt numbers (OR / invoice numbers) needed for BIR aren't recorded anywhere.

From the staff side: encoding orders after the fact is slow, prices and the add-on fee have to be remembered or looked up, and there is no clear confirmation that something was saved correctly.

## Solution

A web app that replaces the workbook for all new transactions.

- **On the shop tablet** (the shop device), staff work a touch-first counter screen (direction B, "Counter tiles"): a status board of orders (Received → Washing → Ready → Collected), a 3-step new-order flow, weigh first (load → customer → payment) that prices the order automatically, one-tap status moves with Undo, "Take ₱X and release" at pickup, shop-cash expenses, clock in/out with a PIN, and a blind cash count at closing. Every action records the active staff member and ends in a clear success message, a warning, an error next to the field it's about, or a confirmation screen for money and voids.
- **On the owners' own logins**, Jake and Erica manage pricing, vouchers, expenses (with OR / invoice no.), remittances, adjustments, attendance, payroll, cash advances, owner balances and the monthly profit allocation — and read reports with real charts that answer "are we making money, where does it go, who owes us, and is the promo worth it."
- Money is always derived, never typed twice: payment status comes from payments, owner balances from expenses, remittances and GCash, expected drawer cash from the day's movements, profit from net sales minus expenses minus gross payroll.

Visual references: the "Laundry app directions" Claude Design canvas (direction B screens) and the "Laundry POS prototype" canvas (clickable counter tablet). Rules were validated in the logic prototype kept on branch `prototype/pos-order-logic`.

## User Stories

### Shop device and staff identity

1. As an owner, I want to sign the shop tablet in as the shop device once, so that staff can use the counter screen without personal accounts.
2. As an owner, I want the shop device session to reach only counter screens, so that owner pages are never one tap away for staff.
3. As a staff member, I want to clock in by tapping my name and entering my 4-digit PIN, so that my shift starts and my actions are recorded under my name.
4. As a staff member, I want to take over the tablet from a colleague with my name and PIN, so that what I do next is recorded as mine.
5. As a staff member, I want to clock out the same way, so that my hours are recorded for payroll.
6. As an owner, I want repeated wrong PINs to lock that staff member out for a few minutes, so that PINs can't be guessed.
7. As an owner, I want every order, payment, status change, expense and cash closing stamped with the active staff member, so that I can trace a shortage.
8. As an owner, I want to add, edit, deactivate staff and reset their PINs, so that the staff list stays current.

### New order (3 steps)

9. As a staff member, I want to find a returning customer by typing part of their name or phone, so that I don't create duplicates.
10. As a staff member, I want recent customers as big tiles, so that regulars take one tap.
11. As a staff member, I want to create a new customer with just a name (phone optional), so that intake is never blocked.
12. As a staff member, I want to type what the scale says and tap its service (bags of the same service add up), seeing each choice’s total with the fee, so that I can weigh and quote before asking the name.
13. As a staff member, I want the add-on fee picked automatically from the total weight, so that I never look it up.
14. As a staff member, I want minimum charges applied automatically, so that small loads are priced correctly.
15. As a staff member, I want a running summary (lines, voucher, add-on fee, total) while I enter the load, so that I can tell the customer the price.
16. As a staff member, I want to choose Cash, GCash or Pay on pickup, with none chosen for me, so that payment fits what the customer does and the drawer count stays true.
17. As a staff member, I want to type the amount received and see the change to hand back, so that I don't do mental math.
18. As a staff member, I want an amount lower than the total saved as a partial payment with the balance shown, so that deposits work.
19. As a staff member, I want to enter a pickup date and special instructions, so that the shop knows when and how.
20. As a staff member, I want saving to print a 58 mm order summary with the order number, so that the customer has a claim slip and the bag gets a tag.
21. As a staff member, I want an empty customer or empty load to send me back to that step with the error under the field, so that I know exactly what to fix.
22. As a staff member, I want a saved screen with the order number for the bag tag and the change or balance, so that I know it saved and what to do next.

### Vouchers

23. As an owner, I want to create a voucher code as a fixed peso amount or a percentage, so that I can run promos.
24. As an owner, I want to set a voucher's minimum services amount, start and end dates, total use limit and once-per-customer rule, so that promos can't be abused.
25. As an owner, I want to switch a voucher off at any time, so that I can end a promo early.
26. As an owner, I want to create a single-use voucher in two steps, so that I can do a one-off favour traceably.
27. As a staff member, I want to type a voucher code and see immediately whether it applies and how much it takes off, so that I can tell the customer.
28. As a staff member, I want a rejected code to say why ("ended Oct 31", "already used by rey", "needs ₱300 in services") under the field, so that I can explain it or clear it and continue.
29. As an owner, I want vouchers to discount services only, never the add-on fee, so that supplies are always covered.
30. As an owner, I want each voucher use recorded with the order, customer, staff member and pesos taken off, so that I can audit promos.

### Status board and order handling

31. As a staff member, I want a status board with Received, Washing and Ready lanes, and the orders collected today one tap away, so that I see the shop's work at a glance.
32. As a staff member, I want each card to show the customer, order number, load, total and payment status (Paid / Partial with amount due / Unpaid), so that I know what's owed.
33. As a staff member, I want to tap a card to open the order, so that every order action starts in one place.
34. As a staff member, I want to move an order to the next status in one tap with an Undo on the message, so that mistakes are cheap.
35. As a staff member, I want orders to move only forward one step at a time (Received → Washing → Ready), so that the board stays truthful.
36. As a staff member, I want to search orders by number, customer name or phone, so that I can find an order at pickup.

### Payments and release

37. As a staff member, I want to take a payment on any unpaid or partial order in two steps (tap order → confirm amount and method), so that collections are quick.
38. As a staff member, I want an empty amount to mean "the full balance", so that the common case needs no typing.
39. As a staff member, I want a fully paid Ready order to release in two taps, so that pickup is fast.
40. As a staff member, I want a Ready order with money due to show "Take ₱X and release", which takes the payment and releases in one confirmation, so that pickup stays two steps.
41. As a staff member, I want a payment smaller than the balance on "Take and release" to be saved without releasing, with a warning showing what's still due, so that laundry never leaves unpaid.
42. As a staff member, I want overpayment by cash to record only the amount due and show the change, so that the drawer reconciles.
43. As a staff member, I want a GCash payment above the amount due to record the full GCash received and the cash change paid out of the drawer, so that both GCash and the drawer match reality.
44. As a staff member, I want payment attempts on fully paid or voided orders refused with a clear message, so that nothing is double-charged.

### Voids and refunds

45. As an owner, I want only owners to void orders, so that staff can't make sales disappear.
46. As an owner, I want a void to require a reason, so that every void is explained.
47. As an owner, I want voiding a paid order to show a confirmation with the refund by method (cash from the drawer, GCash) before anything changes, so that money leaves deliberately.
48. As an owner, I want voided orders kept and marked Voided, never deleted, so that history is complete.
49. As an owner, I want Collected orders to be impossible to void, so that closed days don't change; problems after pickup are customer compensation.
50. As an owner, I want a voided order's voucher use released, so that the customer can use it again.

### Expenses and BIR

51. As a staff member, I want to record an expense paid from shop cash in two steps (what, amount, optional OR / invoice no.), so that the drawer stays explainable.
52. As a staff member, I want to be stopped from recording an expense an owner paid personally, so that owner balances stay owner-controlled.
53. As an owner, I want to record expenses paid by me, the other owner, or shop cash, with category, supplier and OR / invoice no., so that the books match the workbook's "paid by" columns.
54. As an owner, I want expenses without an OR / invoice no. saved with a warning and flagged, so that I can chase receipts for BIR.
55. As an owner, I want expense categories grouped into Salaries, Utilities, Capital expenditures, Inventories, Supplies and Other / SGA, so that reports match how we think about costs.
56. As an owner, I want to add and rename categories and move them between groups, so that the list fits the shop.
57. As an owner, I want to record customer compensation as an expense, so that damage claims show up as a cost.
58. As an owner, I want an expense's month to come from its date, so that bills are never filed under the wrong month.

### Cash, remittances and adjustments

59. As an owner, I want to record a remittance (cash or GCash handed to an owner), so that owner balances and the drawer stay correct.
60. As an owner, I want to enter an adjustment with a reason to set or correct drawer cash, an owner balance, a staff advance balance or a customer balance, so that starting figures and corrections need no special screen.
61. As a staff member, I want to close cash at the end of the day by entering the counted amount without seeing the expected amount, so that the count is honest.
62. As a staff member, I want the result shown after I confirm (matches / over ₱X / short ₱X), so that I know right away.
63. As an owner, I want to see each day's expected cash, counted cash, difference and who counted, so that shortages are visible.
64. As an owner, I want expected drawer cash computed from adjustments, cash payments, cash refunds, GCash-overpayment change, shop-cash expenses, cash advances from the drawer and cash remittances, so that I never compute it by hand.
65. As an owner, I want GCash tracked separately from the drawer, so that the two never mix.

### Customers

66. As an owner, I want a customer page with current orders, history, payments and outstanding balance, so that I can answer customer questions.
67. As an owner, I want to merge two customer records, so that duplicates can be cleaned up.
68. As an owner, I want old unpaid amounts entered as a customer balance adjustment, so that pre-launch debts can be collected.

### Attendance and payroll

69. As an owner, I want to set each staff member's daily rate, shift start and end, and allowance (per day or fixed per payday), so that pay is computed the way the workbook does it.
70. As an owner, I want to review attendance with late clock-ins, early clock-outs and missing clock-outs flagged, so that problems are caught before payroll.
71. As an owner, I want to correct a clock-in or clock-out with a reason, so that mistakes are fixable and recorded.
72. As an owner, I want overtime counted only after I approve it, so that staff can't add hours by staying logged in.
73. As an owner, I want undertime computed from the schedule, so that late arrivals are deducted consistently.
74. As an owner, I want overtime and undertime priced at daily rate ÷ 8 per hour, so that the workbook's rule is kept.
75. As an owner, I want to give a cash advance from shop cash or my own money, so that it is tracked on the staff member's advance balance and not as an expense.
76. As an owner, I want each payroll to suggest deducting outstanding advances, with the option to deduct part, so that repayments fit the staff member's situation.
77. As an owner, I want to generate payroll for a pay period (1st–15th paid on the 20th, 16th–end paid on the 5th), review every line, adjust and approve it, so that payday is one review.
78. As an owner, I want to record the payroll payout once, from shop cash or an owner, so that the ledger and balances update together.
79. As a staff member, I want to see my own hours for the current pay period on the clock-in screen, so that I can spot mistakes early.

### Owners

80. As an owner, I want my own login with full access to everything, so that both owners have equal visibility.
81. As an owner, I want my owner balance shown as "Shop owes Jake ₱X" or "Jake owes the shop ₱X", so that nobody has to interpret a minus sign.
82. As an owner, I want my balance to rise when I pay shop expenses or payroll personally and fall when I receive remittances or GCash payments into my GCash account, so that it matches how Sheet7 worked.
83. As an owner, I want to set which owner the shop's GCash account belongs to, so that GCash payments land on the right balance.
84. As an owner, I want to run a monthly profit allocation (payments collected − expenses − gross payroll) split by our agreed shares, so that profit is divided consistently.
85. As an owner, I want profit payouts recorded separately from owner-balance repayments, so that we can tell profit from reimbursement.
86. As an owner, I want every edit to a money record after that day's cash closing to need a reason and land in the change history, so that nothing changes silently.
87. As a staff member, I want to fix my own entries before cash closing, so that small typos don't need an owner.

### Settings

88. As an owner, I want to add and edit services (per kg or per piece, rate, minimum charge, active), so that the price list is current.
89. As an owner, I want price changes to apply to new orders only, so that existing orders keep the price agreed at drop-off.
90. As an owner, I want to edit the add-on fee bracket table and its customer-facing name, so that the fee matches the shop.
91. As an owner, I want to set the owners' profit shares, so that allocations use the agreed split.

### Reports and dashboard

92. As an owner, I want an admin "Today" page with customers, kilos in, sales, cash and GCash collected, the status board, a quick expense form and who's on shift, so that I see the day in one place.
93. As an owner, I want every report filterable by day, month or custom range, so that I can compare periods.
94. As an owner, I want gross sales, voucher discounts and net sales shown together, so that promos don't hide in totals.
95. As an owner, I want a sales vs expenses trend and profit by month chart, so that I can see whether we're making money.
96. As an owner, I want cash vs GCash collected over time, so that I know how customers pay.
97. As an owner, I want expenses broken down by group and category, so that I know where money goes.
98. As an owner, I want kilos processed and the service mix (Regular / White / Comforter) over time, so that I can plan supplies and staffing.
99. As an owner, I want average order value and busiest days and hours, so that I can schedule staff.
100. As an owner, I want new vs returning customers and top customers, so that I know who keeps us in business.
101. As an owner, I want unpaid balances aged 0–7, 8–30 and 30+ days, so that I chase the right people first.
102. As an owner, I want payroll cost as a share of net sales, so that I know if staffing is sustainable.
103. As an owner, I want each owner's balance over time, so that we can see who has funded the shop.
104. As an owner, I want a voucher report (uses, pesos given away, average order value with and without a voucher), so that I can tell whether a promo is worth it.
105. As an owner, I want a list of expenses missing an OR / invoice no., so that I can complete BIR records.
106. As an owner, I want to export any report or the ledger to Excel, so that our accountant can use it.
107. As an owner, I want a single ledger listing every payment, refund, expense, remittance, adjustment, cash advance and payroll payout by date, so that I can audit any day.

### Feedback, errors and offline

108. As any user, I want reversible actions (status moves) to show a message with Undo for about 10 seconds, so that slips are one tap to fix.
109. As any user, I want money actions and voids to show a summary confirmation before saving, so that money never moves by accident.
110. As any user, I want validation errors shown next to the field, saying what's wrong and how to fix it, so that I'm never guessing.
111. As any user, I want a clear offline banner when the internet drops, with what I typed kept on screen and a Retry, so that I don't lose an order.
112. As any user, I want saving the same action twice by double-tapping to record it once, so that duplicate payments can't happen.

## Implementation Decisions

### Stack and conventions (ADR 0004)

- Next.js App Router with server actions on Vercel; Neon Postgres via Drizzle ORM. Use the Neon **serverless (WebSocket) pool** driver, not the HTTP driver, because commands need interactive transactions and row locks.
- Better Auth for the two owner logins. Staff PIN verification, the shop device session and the active staff member are our own code (ADR 0003).
- Recharts for charts. Excel export with a maintained xlsx-writing library.
- All money is integer centavos end to end; display formatting happens only at the edge.
- All dates are Asia/Manila. A "business day" is the Manila calendar date; pay periods, cash closings and report ranges use it.
- Online only (ADR 0001): no offline queue.

### Module layout

Each module owns its tables and exposes commands and queries. Server actions are thin: they resolve the actor from the session and call one command or query.

- **Identity** — owners (Better Auth), staff records and hashed PINs, shop device session, active staff, PIN lockout.
- **Catalog** — services, add-on fee brackets and label, vouchers and voucher validation.
- **Customers** — customer records, search (name / phone, case- and whitespace-insensitive), merge, balance adjustments.
- **Orders** — order placement and pricing, order lines (price snapshot), status machine, undo, void, release.
- **Payments** — payments, refunds, change paid out, payment status derivation, "take and release".
- **Cash** — adjustments, remittances, cash closings, expected drawer computation, GCash account owner.
- **Expenses** — expenses, categories and groups, OR / invoice no., customer compensation.
- **Attendance** — clock in/out, corrections, overtime approval, undertime computation.
- **Payroll** — pay periods, payroll runs and lines, cash advances and deductions, payout.
- **Owners** — owner balance entries and derivation, profit allocation, profit payouts.
- **Change history** — append-only record of edits to money records.
- **Reports** — read-only queries behind every report and the Today page; Excel export.

### Command contract

Every command takes the actor and an input and returns one of three shapes. This came from the prototype's feedback model and is the contract the UI renders:

```ts
type Actor =
  | { kind: 'owner'; ownerId: string }
  | { kind: 'staff'; staffId: string; deviceId: string };

type CommandResult<T> =
  | { kind: 'success'; data: T; title: string; detail?: string; undoable?: boolean }
  | { kind: 'warning'; data: T; title: string; detail?: string }        // saved, but needs attention
  | { kind: 'error'; title: string; detail?: string; field?: string }   // nothing changed
  | { kind: 'confirm'; title: string; detail: string; token: string };  // re-submit with token to proceed
```

- `field` names the input the error belongs to so the UI shows it beside that field and, in the new-order flow, jumps back to that step (load → step 1, customer → step 2, voucher and pickup date → Extras).
- `confirm` is used for voids with refunds (and any future money action needing a summary); re-submitting with the token performs it.
- Titles and details are user-facing copy in CONTEXT.md vocabulary.
- Every command that writes runs in one database transaction. Commands that touch an order's money lock the order row first, so two taps can't both pay the same balance. Each command carries a client-generated idempotency key; a repeated key returns the first result.

### Pricing rules (validated in the prototype)

- Line amount = quantity × rate snapshot, rounded to the centavo, but never below the service's minimum charge.
- Add-on fee from total kg using the bracket table — the largest bracket whose threshold is ≤ total kg. Seed table from the workbook:

  ```js
  // from the prototype: [from kg, fee in centavos]
  [[1,1100],[7,2200],[14,3300],[20,4400],[26,5500],[32,6600],[44,8800],[50,9900],[56,11000],[68,13200],[74,14300],[80,15400]]
  ```

- Voucher checks run in this order and the first failure is the message: unknown code → switched off → ended → fully used → already used by this customer → below minimum services. Discount: fixed = min(value, services); percent = round(services × pct / 100). Never applied to the add-on fee. One voucher per order.
- Total = services − discount + add-on fee.
- Seed services: Regular ₱30/kg, White ₱40/kg, Comforter ₱70/kg.

### Order status machine

```
Received ──advance──▶ Washing ──advance──▶ Ready ──release (fully paid)──▶ Collected
   │                    │                    │
   └────────── void (owner, reason, refunds paid amounts) ──────────▶ Voided
```

- `advance` moves one step; `undo` reverts the last status change of that order if it was made by the same actor within 15 seconds and nothing else touched the order since.
- `release` requires Ready and a zero balance. `payAndRelease` takes a payment and releases only if the balance reaches zero; otherwise it returns a warning and leaves the order Ready.
- Void is refused for Collected and Voided orders, for staff, and without a reason. With payments, the first call returns `confirm`; the confirmed call writes one refund per method for the full paid amount and releases the voucher use.

### Payment rules (validated in the prototype)

```js
// from the prototype: change is always handed back in cash
const due = balance(order);
const amount = Math.min(offered ?? due, due);       // payment recorded = never more than due
const change = offered != null && offered > due ? offered - due : 0;
recordPayment({ order, method, amount });
if (change && method === 'gcash') recordCashMovement({ kind: 'gcash_change', gcash: +change, cash: -change });
```

- Payment status is derived: no payments → Unpaid; balance > 0 → Partial; balance 0 → Paid. Never stored.
- Refunds are negative payments flagged as refunds, by method.

### Schema outline

Tables (names indicative; all money columns are integer centavos; all rows have created-at and created-by actor):

- `owner` (Better Auth user + profit share), `staff` (name, PIN hash, daily rate, allowance type and amount, shift start and end, active, lockout until), `shop_device`.
- `customer` (name, normalised name, phone nullable, merged-into), `service` (name, unit kg | piece, rate, minimum charge, active), `add_on_bracket` (from kg, fee), `setting` (add-on fee label, GCash owner, etc.).
- `voucher` (code, kind fixed | percent, value, minimum services, starts on, ends on, use limit, once per customer, active), `voucher_use` (voucher, order, customer, discount, released-at).
- `order` (number from a Postgres sequence, formatted WUY-00001; customer; status; services, discount, add-on fee, total; voucher; pickup date; instructions; void reason, voided by), `order_line` (order, service name and unit snapshot, quantity, rate snapshot, amount), `order_status_change` (order, from, to, actor, at).
- `payment` (order, method cash | gcash, amount, is refund, idempotency key).
- `cash_movement` (business day, kind adjustment | remittance | gcash_change | cash_advance | payroll_payout | expense, cash delta, GCash delta, owner, reference, reason).
- `cash_closing` (business day, counted, expected, difference, staff).
- `expense_category` (name, group), `expense` (business day, category, amount, paid from shop | owner, method cash | gcash, OR / invoice no., supplier).
- `attendance` (staff, clock in, clock out, corrected by and reason, approved overtime minutes).
- `cash_advance` (staff, amount, paid from), `payroll_run` (period start and end, pay date, status draft | approved | paid), `payroll_line` (staff, days, basic, allowance, overtime, undertime, advance deduction, net, manual adjustments).
- `owner_balance_entry` (owner, kind paid-for-shop | remittance | gcash-received | adjustment | repayment, amount, reference), `profit_allocation` (month, net sales, expenses, gross payroll, profit, shares), `profit_payout`.
- `change_history` (entity, entity id, actor, reason, before, after, at) — append-only; no update or delete path.

Owner balances, payment status, expected drawer cash and customer balances are computed by queries from these rows, not stored.

### Counter UI (direction B)

- Status board home with three lanes of one column, each scrolling on its own (one lane with tabs on a phone), and Collected today along the bottom; a card moves one step with its own button, and tapping it opens the order sheet; New order is a full-screen 3-step flow, weigh first, navigated by its bag tag, with voucher, pickup date and note under Extras, ending on a saved screen that prints the receipt; take payment, expense, close cash and person switch are modals. The board and New order match the "Counter" and "New order" pages of the "Washed Up Yo — final designs" canvas; the rest matches the "Laundry POS prototype" canvas.
- Touch targets ≥ 44 px (most are 56–76 px); numeric keypad for weights.
- Feedback rendering: success = dark toast (Undo when `undoable`), warning = amber toast, error with `field` = inline under that field, error without `field` = red toast, confirm = modal with Confirm / Go back. Toasts auto-dismiss after ~7 s; a toast with Undo stays 10 s (the server's 15 s undo window leaves slack for a slow connection).
- The cash closing modal never shows the expected amount.
- The receipt is a print-styled route sized for 58 mm paper, opened with the browser print dialog.
- Offline: detect failed requests and `navigator.onLine`; show a banner, keep form state, offer Retry.

### Admin UI (direction B)

- Top navigation: Today, Orders, Customers, Money (ledger, expenses, remittances, adjustments, cash closings), Staff (attendance, payroll, advances), Owners (balances, profit), Reports, Settings.
- Same feedback rendering and confirmation rules as the counter.

### Step budget (acceptance criteria)

| Task | Steps |
|---|---|
| New order | load → customer → payment (3) |
| Take payment | tap order → confirm (2) |
| Move status | tap card → next status (1, with Undo) — counted from the open order |
| Release, paid | tap order → Release (2) |
| Release, money due | tap order → "Take ₱X and release" → confirm (2 after the order is open) |
| Record expense | open form → save (2) |
| Clock in / out | tap name → PIN (2) |
| Close cash | enter count → confirm (2) |
| Void with refund | tap order → Void with reason → confirm refund (3) |

## Testing Decisions

- **A good test** exercises behaviour through the command layer the way a user would — "place an order, take ₱100 GCash and release, expect GCash +₱300 and drawer −₱35" — and asserts on command results and query outputs. It never asserts on table layout, private helpers or SQL.
- **Seam 1 — command layer (most tests).** Tests call the same commands the server actions call, as an owner or as a staff actor, against an in-memory Postgres (PGlite) with the real Drizzle migrations applied. State is built by calling commands, not by inserting rows. Covers every rule in this spec: pricing and brackets, vouchers, payment status, change and GCash change, release and take-and-release, void and refunds, permissions (staff vs owner), undo window, idempotency, expected drawer and blind closing, owner balances, payroll (÷ 8, allowance types, advances, approval), profit allocation, change history, and every report query.
- **Seam 2 — end to end (about four tests).** Playwright against the running app on a tablet-sized viewport: new order in 3 steps, "Take ₱X and release" in 2 steps, a rejected voucher showing its reason under the field, and a blind cash count showing over / short. These check wiring and the step budget only.
- **Prior art.** The logic prototype on branch `prototype/pos-order-logic` holds six walkthroughs (paid drop-off, pay on pickup, vouchers, mistakes and voids, price change, cash closing) with known expected values; port each into seam-1 tests first. Expected values include: 18.5 kg Regular + 3 kg White = ₱719 with ₱281 change from ₱1,000; 6.35 kg White = ₱265; SAVE50 on 12 kg Regular = ₱332; ₱2,000 start + ₱322 cash − ₱635 shop expense = ₱1,687 expected, counted ₱1,677 = short ₱10.
- Test runner: Vitest for seam 1; Playwright for seam 2.

## Out of Scope

- Importing data from the Excel workbook (ADR 0006). Starting figures come in as adjustments.
- Offline mode or an offline sync queue (ADR 0001).
- Issuing BIR-registered sales invoices from the POS (ADR 0002). Only supplier OR / invoice numbers on expenses are in scope.
- Tracking bills owed with due dates (payables) (ADR 0002).
- Text-message or other notifications to customers.
- A loyalty program and free-form manual discounts (vouchers are the only discount).
- Partial refunds (damage is customer compensation, an expense).
- Customer-facing pages or online ordering.
- Multiple branches.

## Further Notes

- **Still needed from the client** before the matching parts can be finished: the owners' profit-share percentages; the customer-facing name for the add-on fee; the receipt printer model; confirmation of the pay-period cut-offs; and their agreement that Excel import is dropped from the original proposal's scope.
- **Workbook figures won't match one to one during the trial period**, by design: cash advances are no longer expenses (ADR 0005), months come from dates, and several workbook formulas are wrong (`Copy of Summary 2026!S15`/`S16` reference row 1; January utilities omit "Others"; `Sheet7!I66` subtracts instead of adds; November bills sit in the October block).
- **Seed data:** services and rates, the add-on bracket table, the expense categories and groups taken from the workbook's summary sheet, the two owners, and the staff list.
- The design canvases are private to the owner of this project until shared.
