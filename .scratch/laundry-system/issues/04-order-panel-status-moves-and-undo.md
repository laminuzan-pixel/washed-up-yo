# 04 — Order panel, status moves and Undo

**What to build:** Tapping a card on the status board opens the order panel with its lines, add-on fee, total, paid, still due, payment status and laundry status. From the panel, the active staff member moves the order forward one step (Received → Washing → Ready) in one tap; the message offers Undo for 10 seconds. Staff can also search orders by number, customer name or phone. See spec: Order status machine.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] The order panel opens from any card and closes back to the board.
- [ ] "Move to Washing" / "Move to Ready" moves one step only; orders can't skip steps or move backward except via Undo.
- [ ] Undo reverts the last status change if made by the same person within 15 seconds and nothing else touched the order; otherwise it's refused with a clear message.
- [ ] Every status change is recorded with who and when.
- [ ] Order search finds by order number, customer name or phone.
- [ ] Seam-1 tests cover forward moves, refusing moves from Ready / Collected / Voided, the undo window, and undo after another action.
