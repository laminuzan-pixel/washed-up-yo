# 09 — Offline banner and Retry

**What to build:** When the tablet loses its connection or a save fails on the network, the counter shows a clear offline banner, keeps everything typed on screen, and offers Retry. Retrying reuses the same idempotency key, so a save that actually reached the server isn't recorded twice. No offline queue (ADR 0001).

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] Going offline shows a banner within a few seconds; coming back hides it.
- [ ] A failed save keeps the form state and shows Retry; Retry succeeds once online.
- [ ] Retrying a save that had already succeeded doesn't create a duplicate order or payment.
