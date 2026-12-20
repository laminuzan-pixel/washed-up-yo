# WUY Laundry

A shop management system for one laundry shop run by two owners. It replaces the shop's Excel workbook: staff take orders and payments on a shop tablet, and owners manage money, staff and reports.

## Orders

**Order**:
One customer drop-off, priced from its order lines, identified by an order number.
_Avoid_: Transaction, sale, job, ticket

**Order line**:
One service on an order with its quantity (kg or pieces) and the price agreed at intake.
_Avoid_: Item, load

**Service**:
A priced kind of laundry work, charged per kg or per piece, with an optional minimum charge (e.g. Regular, White, Comforter).
_Avoid_: Package, product, category

**Add-on fee**:
A fee added to an order based on its total weight, looked up from a bracket table (e.g. ₱11 from 1 kg, ₱44 from 20 kg). Final customer-facing name to be confirmed with the client.
_Avoid_: Additional fee, extra

**Order status**:
Where the laundry is: Received, Washing, Ready, Collected, or Voided. Separate from payment status.
_Avoid_: Stage, state

**Release**:
Handing a Ready order to the customer, which moves it to Collected. Requires the order to be fully paid; when money is due, taking it and releasing are one action.
_Avoid_: Claim, pickup (as a verb)

**Void**:
Cancelling an order before it is Collected. Owner only, with a reason. The order is kept, never deleted, and any payments are refunded.
_Avoid_: Delete, cancel

**Refund**:
Money returned for a voided order: always its full paid amount, by the same methods it was paid. There are no partial refunds.
_Avoid_: Return, reversal

**Customer compensation**:
An expense an owner records to make good a problem after pickup, such as a damaged item. Never a change to the order.
_Avoid_: Partial refund, discount

**Order dates**:
An order's drop-off, Ready and Collected date and time. An owner can correct them with a reason, keeping drop-off ≤ Ready ≤ Collected ≤ now and outside closed months; payments keep their own dates.
_Avoid_: Timestamps

**Orders washed**:
Orders moved to Ready on a given day, with their kilos; a move that is undone doesn't count. The measure of the work staff finished that day, apart from the orders taken in.
_Avoid_: Done, finished, processed

**Round-up**:
What an order's total goes up by to reach a whole peso: a total with any centavos rounds up to the next peso. Shown as "Rounded up" on the bag tag, order and receipt, and counted with the services, so gross sales minus voucher discounts still equals the total.
_Avoid_: Rounding fee, adjustment

**Order number**:
The order's permanent sequential number (WUY-00001), printed on the receipt and the bag tag.

**Voucher**:
A code an owner creates that staff enter at the POS to take a fixed or percentage discount off the order total, add-on fee included. One per order; the only way to discount an order.
_Avoid_: Coupon, promo, discount code, manual discount

## Money

**Payment**:
Money received against one order, by cash or GCash. An order can have several.
_Avoid_: Collection (for a single payment), deposit

**Gross sales**:
The value of orders before voucher discounts. Not money received.
_Avoid_: Total money received

**Collected**:
Money received in payments in a period, less refunds, whichever order it was for.
_Avoid_: Gross sales, income, total received

**Unpaid**:
What is still owed on orders.
_Avoid_: Pending, receivable, balance due

**Split payment**:
Paying an order with both GCash and cash in one step: two payments, with any change coming only from the cash part.
_Avoid_: Mixed payment

**On hand**:
Shop money someone holds right now: the cash in the drawer, or what an owner owes the shop.
_Avoid_: Balance (for the drawer)

**Net sales**:
Gross sales minus voucher discounts; the figure profit is computed from.

**Adjustment**:
An owner-entered correction to a cash, owner, staff advance or customer balance, with a reason. How starting figures enter the system.
_Avoid_: Opening balance, manual entry

**Payment status**:
Unpaid, Partial or Paid, worked out from an order's payments. Never entered by hand.

**Change**:
Cash handed back when a customer pays more than is due. Only the amount due counts as the payment; change for a GCash overpayment comes out of the cash drawer and is recorded as such.
_Avoid_: Overpayment, credit

**Expense**:
Money already spent on the shop, recorded with who paid it: shop cash or one of the owners.
_Avoid_: Payable, bill, withdrawal

**Expense group**:
The reporting bucket an expense category belongs to: Salaries, Utilities, Capital expenditures, Inventories, Supplies, or Other / SGA.

**OR / Invoice no.**:
The number on a receipt a supplier gave the shop, recorded on an expense. Optional; an expense without one counts as missing it.
_Avoid_: BIR number, receipt ID

**Remittance**:
Shop cash or GCash handed over to an owner.
_Avoid_: Withdrawal, transfer

**Cash closing**:
The end-of-day count of the cash drawer: staff see the cash the drawer should hold, enter what they counted, and the difference is the over or short.
_Avoid_: Reconciliation, cash-out

**Ledger**:
The single dated list of every payment, expense, remittance and payroll payout.

**GCash account**:
The shop's GCash wallet, which belongs to one owner; every GCash payment counts as received by that owner.

**Owner balance**:
What the shop and an owner owe each other: money the owner paid for the shop, minus remittances, GCash payments they received, and cash payments they took on orders they recorded away from the counter. Shown as "Shop owes Jake ₱X" or "Jake owes the shop ₱X".
_Avoid_: Owner advance, capital

**Profit allocation**:
The monthly split of profit (payments collected − expenses − gross payroll) between the owners by their agreed shares. Reports use the same profit figure. A draft always shows the latest figures; it can be approved once the month has ended, every pay period in it that had shifts has an approved payroll, and the shop device has synced since the month ended.

**Closed month**:
A month whose profit allocation is approved. No payment or expense dated in it can be added or changed; late items are recorded with today's date.

**Profit payout**:
Money paid to an owner from an approved profit allocation, recorded apart from owner balance repayments: from drawer cash, the shop GCash, or kept from shop money the owner already holds (which lowers what they owe the shop).
_Avoid_: Dividend, withdrawal

**Owner investment**:
Money an owner put into the shop (starting capital, a machine, a renovation), kept on the Owners → Investment tab as a record only. It is not part of the owner balance, profit, payouts or reports; fixes and removals need a reason and go to the change history.
_Avoid_: Capital contribution, owner loan

**Change history**:
The permanent record of every edit to a money record: who, when, why, and the before and after values.
_Avoid_: Log, audit trail

## People

**Owner**:
One of the two people who own the shop. Each has an owner login with full access.
_Avoid_: Admin, user, partner

**Staff**:
A person who works the counter. Has no login, only a 4-digit PIN.
_Avoid_: Employee, user, cashier

**Shop device**:
The shop's one tablet, kept signed in to run the POS and the clock-in screen. It keeps working without internet for as long as an outage lasts. There is never a second counter device: connecting a replacement disconnects the old one.
_Avoid_: Kiosk, terminal, offline device

**Waiting change**:
Counter work done on the shop device that the system has not received yet. It is kept on the tablet until a sync succeeds.
_Avoid_: Pending, queue, unsynced item

**Sync**:
The shop device sending its waiting changes to the system and receiving the latest prices, staff, vouchers and orders. Happens on its own whenever there is internet, or when staff tap Sync now.
_Avoid_: Upload, refresh, backup

**Last sync**:
The last time the shop device had no waiting changes and had the system's latest data. Owners see it with the number of waiting changes the tablet last reported.
_Avoid_: Last seen, last online

**Sync problem**:
A waiting change that clashes with something an owner did in admin while the shop device was offline, such as an order voided in admin and released at the counter; or something about a sync an owner should check, such as the tablet's clock being off. The owner's change stands, except that a voucher discount the customer already got is kept. The counter's change, including any money it took, is listed for an owner to resolve, never silently dropped.
_Avoid_: Conflict, sync error

**Active staff**:
The person currently working the shop device, set by their PIN — a staff member, or an owner, whose PIN also unlocks owner-only counter actions such as voids. Recorded on every order, payment and status change they make.

## Payroll

**Pay period**:
Half a month of work: the 1st–15th (paid on the 20th) or the 16th–end of month (paid on the 5th).

**Payroll**:
One pay period's computed pay for every staff member, approved by an owner and then paid out once. It can't be approved until the shop device has synced since the period ended.

**Daily rate**:
A staff member's pay for one full scheduled day; their hourly rate for overtime and undertime is the daily rate ÷ 8.

**Allowance**:
Extra pay on top of the daily rate, set per staff member as either an amount per day worked or a fixed amount per payday.

**Overtime**:
Time worked after the scheduled shift end, counted only for the part an owner approves: all of it, or less in 30-minute steps.
_Avoid_: OT (in UI copy)

**Undertime**:
Scheduled time not worked, from late clock-ins and early clock-outs.
_Avoid_: UT, late (as a noun)

**Cash advance**:
Money given to a staff member ahead of payday, deducted from a later payroll. Not an expense.
_Avoid_: CA, loan, vale
