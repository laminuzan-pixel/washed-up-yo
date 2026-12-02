# 12 — Change history and editing money records

**What to build:** Before a day's cash closing, staff can fix their own entries (payments, expenses) from that day. After closing, only owners can edit money records, and every edit requires a reason. Every edit to a money record — by anyone — is written to the change history (who, when, why, before, after), which can't be edited or deleted. Owners can browse the change history and see it on the record itself.

**Blocked by:** 11

**Status:** ready-for-agent

- [ ] Staff editing their own same-day entry before closing succeeds and is recorded in the change history.
- [ ] Staff editing after closing, or editing someone else's entry, is refused.
- [ ] Owner edits after closing require a reason and are recorded with before and after values.
- [ ] There is no path to change or delete change-history entries.
- [ ] Seam-1 tests cover each rule.
