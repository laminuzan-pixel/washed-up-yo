# The counter works offline on the one shop device, as an installable web app

Supersedes [0001](0001-online-only-v1.md). The client asked for the counter to keep working through internet and power outages that can last days, so offline mode is now in scope as the paid add-on 0001 anticipated.

The shop has exactly one shop device, and it is the only place counter work happens, so two devices can never disagree. Its work is saved on the tablet as waiting changes and synced automatically when there is internet, or with Sync now. There is no time limit on working offline; after 24 hours without a sync the counter warns that prices and vouchers may be out of date, but never blocks.

We kept the current Next.js site, installed on an Android tablet as a web app, instead of building a separate Expo app. Either way the tablet needs a local copy of the data, the business rules running locally, and a queue to replay; Expo would add a second counter UI to build and maintain without removing any of that. The domain modules already take their database and time as inputs, and commands already accept idempotency keys, so the same code can run against a local copy and be replayed safely.

Order numbers stay final on the receipt and bag tag: the tablet holds a reserved block of 1,000 numbers, topped up on every sync, and warns at 100 left. If a block runs out offline it continues with the numbers right after it.

The only remaining clash is between the tablet and the owners' admin pages, which can still move, void or edit orders, vouchers, staff and cash. Owners are asked not to edit in admin while the tablet is offline, and admin shows a banner when it has not checked in, but the advice can't be enforced, so there is a rule: the owner's change wins and the tablet's change becomes a sync problem. Money already taken at the counter is the exception and always stands; a voucher turned off in admin while the customer used it offline keeps its discount and is listed for information. The tablet goes by the staff, PINs and vouchers from its last sync; a sign-in by staff deactivated since then is flagged.

Voids and edits to saved orders and payments still need internet, so corrections are made against the latest figures. Cash closing works offline so each day keeps its own blind count; the server recomputes the expected amount on sync and flags a difference. Times come from the tablet's clock; a sync that finds the clock more than 5 minutes off warns the owners, who fix affected times with the existing corrections. Duplicate customers added offline are handled with the existing Merge.

The tablet keeps open orders, everything with money moved in the last 40 days (or since the last cash count, if older), and all customers, vouchers, staff and prices; a search on the counter finds only what it keeps. A payment the tablet took on an order an owner voided meanwhile can't be added to that order, so it is listed as a sync problem with its amount for the owner to settle.

We accepted one security cost: to check PINs offline, the tablet holds the hashed PINs of staff and owners, and a 4-digit PIN hash can be cracked by anyone who copies the tablet's stored data. Owner PINs only unlock counter tools, not the admin pages, and the shop device's token was already enough to act as the counter. The server trusts the tablet's record of who did what, as it trusts its token.

Two rules keep unsent work from being lost or left out. Only one shop device can be connected: connecting a replacement disconnects the old one, and admin first warns if the old tablet last reported waiting changes. A payroll or profit allocation can't be approved until the tablet has synced after its period ended, so offline clock-ins and payments always reach the figures before they are locked.
