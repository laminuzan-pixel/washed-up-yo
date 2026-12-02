# 02 — Shop device, staff and owner PINs, clock in and out

**What to build:** An owner signs the shop tablet in as the shop device. On the tablet, anyone working the counter taps their name and enters their 4-digit PIN to clock in and become the active staff member; tapping another name and PIN takes over; clocking out ends the shift. Owners have a PIN too: taking over with it unlocks owner-only counter actions until someone else takes over, without reaching owner pages. Owners manage staff (name, PIN reset, active). Wrong PINs lock that person out for a few minutes. See ADR 0003 and the glossary entries Shop device and Active staff.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] An owner can register the tablet as the shop device; that session reaches only counter screens, never owner pages.
- [ ] An owner can add, edit, deactivate staff and set or reset their PIN (stored hashed); owners can set their own shop-device PIN.
- [ ] Clock in and clock out each take 2 steps (tap name → PIN) and record the time in Manila time.
- [ ] Taking over the tablet changes the active staff member; the top bar shows who it is and whether they're staff or owner.
- [ ] Five wrong PINs lock that person out for a few minutes, with a message saying when they can try again.
- [ ] A staff member sees their own hours for the current pay period on the clock-in screen.
- [ ] Seam-1 tests cover clock in/out, takeover, lockout, an owner PIN producing an owner actor on the device, and a staff actor being refused an owner-only command.
