# 23 — End-to-end step-budget tests

**What to build:** About four Playwright tests against the running app on a tablet-sized viewport, checking wiring and the step budget only (rules are covered by seam 1): a new order in 3 steps; "Take ₱X and release" in 2 steps from the open order; a rejected voucher showing its reason under the field; a blind cash count showing over or short after confirming.

**Blocked by:** 06, 07, 11

**Status:** ready-for-agent

- [ ] The four tests run in CI against a seeded test database.
- [ ] Each test counts the screens it passes through and fails if the step budget is exceeded.
