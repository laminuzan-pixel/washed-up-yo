# 01 — Walking skeleton: owner login and the service price list

**What to build:** An owner opens the deployed app, signs in with their owner login, and manages the service price list — adds, edits and deactivates services priced per kg or per piece with a rate and optional minimum charge. The three workbook services (Regular ₱30/kg, White ₱40/kg, Comforter ₱70/kg) are seeded. This slice lays the path every later ticket reuses: Next.js App Router on Vercel, Neon Postgres via Drizzle with the serverless WebSocket pool, Better Auth for the two owners, the command contract (success / warning / error with field / confirm), money as integer centavos, Asia/Manila business days, and the seam-1 test harness (commands run against in-memory Postgres with the real migrations). See spec: Stack and conventions, Command contract, Testing Decisions.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] The app deploys to Vercel and connects to a Neon database; migrations run from the repo.
- [ ] Both owners (Jake, Erica) can sign in and out; signed-out users can't reach any owner page.
- [ ] An owner can add, edit and deactivate a service (name, kg or piece, rate, minimum charge); deactivated services stay on old orders but can't be picked for new ones.
- [ ] Commands return the shared result shape; an invalid rate comes back as an error naming its field and is shown beside that field.
- [ ] Amounts are stored in centavos and displayed as ₱ with two decimals.
- [ ] A seam-1 test suite runs locally and in CI with no network: it acts as an owner and exercises the service commands against in-memory Postgres.
- [ ] Owner pages use the direction B look (Figtree, teal palette) from the "Laundry app directions" canvas.
