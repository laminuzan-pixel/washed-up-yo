# 03 — New order (pay later) and the status board

**What to build:** On the tablet, the active staff member takes an order in 3 steps — customer, load, payment — choosing "Pay on pickup" (payments arrive in ticket 05). Step 1 finds a customer by part of their name or phone (case- and whitespace-insensitive), offers recent customers as tiles, or creates one with just a name. Step 2 has service tiles with a number keypad; line amounts use the rate snapshot and minimum charge, and the add-on fee is picked from total kg using the bracket table. A running summary shows lines, add-on fee and total. Saving gives the order its permanent number (WUY-00001 from a database sequence), shows it in Received on the status board, and opens a 58 mm print-styled order summary. Matches the "Laundry POS prototype" canvas.

Add-on brackets to seed (from the prototype; [from kg, fee in centavos], largest threshold ≤ total kg wins):

```js
[[1,1100],[7,2200],[14,3300],[20,4400],[26,5500],[32,6600],[44,8800],[50,9900],[56,11000],[68,13200],[74,14300],[80,15400]]
```

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] The status board shows Received, Washing, Ready and Collected columns with customer, order number, load, total and payment status on each card.
- [ ] New order is exactly 3 steps; pickup date and special instructions can be entered.
- [ ] An empty customer returns to step 1 with the error under the field; an empty load returns to step 2 with the error under the tiles.
- [ ] Pricing matches the prototype: 18.5 kg Regular + 3 kg White = ₱719.00; 6.35 kg White = ₱265.00; 5 kg Regular = ₱161.00.
- [ ] Changing a service rate afterwards doesn't change existing orders (price snapshot); a new order uses the new rate.
- [ ] Owners can edit the add-on bracket table and the fee's customer-facing name in settings.
- [ ] The order records the active staff member; the success message names the order number and total.
- [ ] The order summary prints on 58 mm paper through the browser print dialog.
- [ ] Seam-1 tests port the prototype's pricing and price-change cases.
