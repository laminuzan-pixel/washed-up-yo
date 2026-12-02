# 06 — Release, and "Take ₱X and release"

**What to build:** A fully paid Ready order shows "Release to <customer>"; one tap moves it to Collected. A Ready order with money due shows "Take ₱X and release"; it opens the payment screen with the balance filled in, and confirming takes the payment and releases in the same step. If the amount is less than the balance, the payment is saved, the order stays Ready, and a warning shows what's still due. Plain release with money due is refused and points to "Take ₱X and release".

**Blocked by:** 04, 05

**Status:** ready-for-agent

- [ ] Release requires Ready and a zero balance; it records who released the order.
- [ ] "Take ₱X and release" is 2 steps once the order is open, and one message confirms both the payment and the release.
- [ ] Prototype case: pheng's ₱265 order — ₱200 GCash leaves it Ready with ₱65 due (warning); then ₱100 GCash releases it with ₱35 change in cash.
- [ ] Orders that aren't Ready can't be released.
- [ ] Seam-1 tests port the prototype's "Pay on pickup" walkthrough.
