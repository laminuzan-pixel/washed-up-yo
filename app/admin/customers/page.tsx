import Link from "next/link";
import { peso } from "@/domain/money";
import { daysBetween, manilaDay } from "@/domain/time";
import { getAddOnSettings } from "@/modules/catalog";
import { customerPage, listCustomers } from "@/modules/customers";
import { getOrder } from "@/modules/orders";
import { requireOwner } from "@/server/session";
import { PayBadge } from "@/ui/pay-badge";
import { OrderPanel } from "../../counter/order-panel";
import * as orderActions from "../order-actions";
import { s } from "../money/money-ui";
import { Dialog } from "../staff/staff-ui";
import { Avatar } from "./avatar";
import { BalanceForm, MergeButton, MergeSearch } from "./customer-tools";
import { Directory, type Person } from "./directory";
import { ProfileSheet } from "./profile-sheet";

const shortDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const ago = (days: number) =>
  days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;

/**
 * Customers as a directory beside one customer's profile: what they owe, their open orders, and how to reach them.
 * ?do=balance and ?do=merge open the profile's two tools in a dialog; the merge searches with ?dup= and confirms with ?merge=.
 */
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{
    c?: string;
    q?: string;
    order?: string;
    do?: string;
    dup?: string;
    merge?: string;
  }>;
}) {
  const { db, now } = await requireOwner();
  const {
    c: picked,
    q = "",
    order: orderId,
    do: tool,
    dup,
    merge: mergeId,
  } = await searchParams;
  const today = manilaDay(now);
  const all = await listCustomers(db, "", 10_000);
  const sel = all.find((x) => x.id === picked) ?? all[0];
  const [profile, open, addOn] = await Promise.all([
    sel ? customerPage(db, sel.id) : null,
    orderId ? getOrder(db, orderId) : null,
    getAddOnSettings(db),
  ]);

  const owers = all.filter((x) => x.balance > 0);
  const people: Person[] = all.map((x) => ({
    id: x.id,
    name: x.name,
    phone: x.phone,
    balance: x.balance,
    meta: `${plural(x.orders, "order")} · ${x.lastVisit ? ago(daysBetween(x.lastVisit, today)) : "no visits yet"}`,
  }));
  const here = sel ? `/admin/customers?c=${sel.id}` : "/admin/customers";
  // The merge starts by searching for the customer's own name: duplicates are usually the same name typed again.
  const dupQuery = dup ?? sel?.name ?? "";
  const dupSel =
    tool === "merge" && mergeId && mergeId !== sel?.id
      ? all.find((x) => x.id === mergeId)
      : undefined;
  const [candidates, dupProfile] = await Promise.all([
    tool === "merge" && sel && !dupSel && dupQuery
      ? listCustomers(db, dupQuery, 20)
      : [],
    dupSel ? customerPage(db, dupSel.id) : null,
  ]);
  const mergeHref = `${here}&do=merge`;

  return (
    <div className="space-y-4 lg:space-y-5">
      <div>
        <h1 className="font-display text-3xl font-semibold lg:text-4xl">
          Customers
        </h1>
        <p className="mt-0.5 font-semibold text-ink-muted">
          {all.length} on file
          {owers.length > 0 && (
            <b className="text-warning">
              {" "}
              · {owers.length} owe{" "}
              {peso(owers.reduce((t, x) => t + x.balance, 0))}
            </b>
          )}
          {owers.length > 0 && (
            <>
              {" · "}
              <a href="/admin/export?report=customers" className="text-soap underline-offset-2 hover:underline">
                Export who owes
              </a>
            </>
          )}
        </p>
      </div>

      {/* Side by side, both panels share one height: the profile's, never under 640px. The list scrolls inside. */}
      <div className="grid gap-4 lg:min-h-[640px] lg:grid-cols-[380px_minmax(0,1fr)]">
        <Directory people={people} selectedId={sel?.id} initialQuery={q} />
        {sel && profile ? (
          // On a phone the profile only shows (as a sheet) once a name is tapped.
          <ProfileSheet open={sel.id === picked} closeHref="/admin/customers">
            <Profile sel={sel} profile={profile} today={today} here={here} />
          </ProfileSheet>
        ) : (
          <section className="rounded-2xl border border-line bg-white p-4 text-ink-muted shadow-sm">
            No customers yet. They’re added at the counter with their first
            order.
          </section>
        )}
      </div>

      {open && (
        <OrderPanel
          order={open}
          canVoid
          actions={{ ...orderActions }}
          addOnLabel={addOn.label}
          closeHref={here}
        />
      )}

      {/* The admin dialog's colours and line-height live on the Money root; display: contents adds no box. */}
      <div className={s.root} style={{ display: "contents" }}>
        {sel && tool === "balance" && (
          <Dialog
            title="Add an old unpaid balance"
            closeHref={here}
            hint={`For money ${sel.name} owed before the app. It shows as an order on ${sel.name} and is collected at the counter like any payment.`}
          >
            <BalanceForm
              customerId={sel.id}
              name={sel.name}
              owes={sel.balance}
              closeHref={here}
            />
          </Dialog>
        )}
        {sel && tool === "merge" && (
          <Dialog
            title={`Merge a duplicate into ${sel.name}`}
            closeHref={here}
            wide
            hint={
              dupSel
                ? undefined
                : `Find the other record for the same person. Its orders and payments move to ${sel.name}.`
            }
          >
            {dupSel ? (
              <MergeConfirm
                keep={sel}
                dup={dupSel}
                payments={dupProfile?.payments.length ?? 0}
                here={here}
                backHref={`${mergeHref}&dup=${encodeURIComponent(dupQuery)}`}
              />
            ) : (
              <>
                <MergeSearch path={mergeHref} query={dupQuery} />
                <div className="-mx-2 grid gap-0.5">
                  {candidates
                    .filter((x) => x.id !== sel.id)
                    .map((x) => (
                      <Link
                        key={x.id}
                        href={`${mergeHref}&dup=${encodeURIComponent(dupQuery)}&merge=${x.id}`}
                        scroll={false}
                        className="group grid min-h-14 grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl p-2 hover:bg-surface"
                      >
                        <Avatar
                          id={x.id}
                          name={x.name}
                          owes={x.balance > 0}
                          className="row-span-2"
                        />
                        <span className="min-w-0 truncate font-bold">
                          {x.name}
                        </span>
                        <span className="col-start-2 min-w-0 truncate text-[13px] text-ink-muted">
                          {dupMeta(x)}
                        </span>
                        <span className="col-start-3 row-span-2 row-start-1 rounded-xl border-[1.5px] border-line-strong px-3 py-1.5 text-[14px] font-bold whitespace-nowrap text-soap group-hover:border-soap group-hover:bg-white">
                          Merge in
                        </span>
                      </Link>
                    ))}
                  {dupQuery && candidates.every((x) => x.id === sel.id) && (
                    <p className="mx-2 my-4 text-ink-muted">
                      No other customers match “{dupQuery}”.
                    </p>
                  )}
                </div>
              </>
            )}
          </Dialog>
        )}
      </div>
    </div>
  );
}

/** "No phone · 3 orders · owes ₱120.00". */
const dupMeta = (x: {
  phone: string | null;
  orders: number;
  balance: number;
}) =>
  `${x.phone ?? "No phone"} · ${plural(x.orders, "order")}${x.balance > 0 ? ` · owes ${peso(x.balance)}` : ""}`;

/** Which record goes into which, and what that does. */
function MergeConfirm({
  keep,
  dup,
  payments,
  here,
  backHref,
}: {
  keep: Listed;
  dup: Listed;
  payments: number;
  here: string;
  backHref: string;
}) {
  const fromName =
    dup.name === keep.name ? `${dup.name} (the other one)` : dup.name;
  const side = (x: Listed, name: string, isKeep?: boolean) => (
    <div
      className={`flex min-w-0 items-center gap-3 rounded-xl p-3 ${isKeep ? "bg-soap-100 shadow-[inset_0_0_0_2px_var(--color-soap)]" : "bg-surface"}`}
    >
      <Avatar id={x.id} name={x.name} owes={x.balance > 0} />
      <div className="grid min-w-0">
        <b className="text-[16px] leading-5 wrap-anywhere">{name}</b>
        <small className="text-[13px] leading-[18px] text-ink-muted">
          {dupMeta(x)}
        </small>
      </div>
    </div>
  );
  return (
    <>
      <div className="grid items-center gap-2 min-[900px]:grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)]">
        {side(dup, fromName)}
        <svg
          className="size-7 justify-self-center text-ink-muted max-[899px]:rotate-90"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
        {side(keep, keep.name, true)}
      </div>
      <ul className="grid list-disc gap-1.5 pl-5 text-[15px] leading-[21px]">
        <li>
          <b className="tabular-nums">
            {plural(dup.orders, "order")} and {plural(payments, "payment")}
          </b>{" "}
          move to {keep.name}
        </li>
        <li>
          {dup.balance > 0
            ? `${peso(dup.balance)} owed adds to ${keep.name}’s ${peso(keep.balance)}, so ${keep.name} owes ${peso(dup.balance + keep.balance)}`
            : "Nothing owed moves over"}
        </li>
        <li>{fromName} stops showing in search</li>
      </ul>
      <p className="rounded-xl bg-danger-100 px-3 py-2 text-[14px] font-bold text-danger">
        This can’t be undone.
      </p>
      <MergeButton
        keepId={keep.id}
        mergeId={dup.id}
        label={`Merge into ${keep.name}`}
        doneHref={here}
        backHref={backHref}
      />
    </>
  );
}

type Listed = Awaited<ReturnType<typeof listCustomers>>[number];
type Profile = NonNullable<Awaited<ReturnType<typeof customerPage>>>;

function Profile({
  sel,
  profile: c,
  today,
  here,
}: {
  sel: Listed;
  profile: Profile;
  today: string;
  here: string;
}) {
  const tel = (c.phone ?? "").replace(/\D/g, "");
  const owing = c.openOrders.filter((o) => o.due > 0);
  const firstOwing = owing[0];
  const lastDays = sel.lastVisit ? daysBetween(sel.lastVisit, today) : null;
  const stat = "min-w-0 rounded-xl bg-surface p-3";
  const statLabel = "text-[13px] font-semibold text-ink-muted";
  const statValue =
    "mt-0.5 block font-display text-[22px] leading-7 font-semibold tabular-nums";
  const act =
    "inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] border-line-strong bg-white px-3.5 text-sm font-bold whitespace-nowrap hover:border-soap hover:text-soap";

  return (
    <section
      id="profile"
      aria-labelledby="prof-h"
      className="grid min-w-0 content-start gap-5 bg-white p-4 pt-1 lg:rounded-2xl lg:border lg:border-line lg:pt-4 lg:shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-4">
        <Avatar id={c.id} name={c.name} owes={c.balance > 0} large />
        <div className="min-w-0 flex-[1_1_180px]">
          <h2
            id="prof-h"
            className="font-display text-[28px] leading-8 font-semibold"
          >
            {c.name}
          </h2>
          <p
            className={`mt-0.5 font-semibold ${c.phone ? "text-ink-muted" : "text-ink-muted/80 italic"}`}
          >
            {c.phone ?? "No phone on file"}
          </p>
        </div>
        {tel && (
          <div className="flex flex-wrap gap-2">
            <a className={act} href={`tel:${tel}`}>
              <svg
                className="size-[18px]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
              </svg>
              Call
            </a>
            <a className={act} href={`sms:${tel}`}>
              <svg
                className="size-[18px]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 5h16v11H9l-5 4z" />
              </svg>
              Text
            </a>
          </div>
        )}
      </div>

      {/* Three across from tablet width; on a phone, Owes takes its own row so big amounts fit. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div
          className={`${stat} col-span-2 sm:col-span-1 ${c.balance > 0 ? "bg-warning-100" : ""}`}
        >
          <p className={statLabel}>Owes</p>
          <b className={`${statValue} ${c.balance > 0 ? "text-warning" : ""}`}>
            {c.balance > 0 ? peso(c.balance) : "Paid up"}
          </b>
        </div>
        <div className={stat}>
          <p className={statLabel}>Orders</p>
          <b className={statValue}>{sel.orders}</b>
        </div>
        <div className={stat}>
          <p className={statLabel}>Last visit</p>
          <b className={statValue}>
            {sel.lastVisit ? shortDate(sel.lastVisit) : "—"}
          </b>
          {lastDays !== null && (
            <small className="block text-[13px] font-semibold text-ink-muted">
              {ago(lastDays)}
            </small>
          )}
        </div>
      </div>

      {firstOwing && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-warning-100 px-4 py-3">
          <p className="flex-[1_1_220px] text-[15px] leading-5">
            <b>{peso(c.balance)} to collect</b>
            <span className="block text-[13px] text-ink-muted">
              {owing.length > 1
                ? `Across ${owing.length} orders, oldest first. `
                : ""}
              Collect at pickup, or record it now if they already sent GCash.
            </span>
          </p>
          <Link
            href={`${here}&order=${firstOwing.id}`}
            scroll={false}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-soap bg-soap px-5 text-[15px] font-bold text-white hover:bg-brand-800"
          >
            Take payment · {peso(firstOwing.due)}
          </Link>
        </div>
      )}

      <div>
        <h3 className="mb-1 flex items-baseline gap-2 font-bold">
          Open orders{" "}
          <span className="text-sm font-semibold text-ink-muted">
            {c.openOrders.length}
          </span>
        </h3>
        {c.openOrders.map((o) => (
          <Link
            key={o.id}
            href={`${here}&order=${o.id}`}
            scroll={false}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-line py-3 last:border-b-0 hover:bg-surface"
          >
            <span className="font-mono text-sm font-semibold">{o.number}</span>
            <span className="text-right font-bold tabular-nums">
              {peso(o.total)}
            </span>
            <span className="truncate text-[13px] text-ink-muted">
              {orderNote(o, today)}
            </span>
            <span className="justify-self-end">
              <PayBadge
                status={
                  o.due === 0 ? "Paid" : o.paid === 0 ? "Unpaid" : "Partial"
                }
                due={o.due}
              />
            </span>
          </Link>
        ))}
        {c.openOrders.length === 0 && (
          <p className="mt-2 text-ink-muted">
            Nothing open. Everything they dropped off has been picked up.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm font-bold text-soap">
        <Link
          href={`/admin/customers/${c.id}#history`}
          className="hover:underline"
        >
          All {plural(sel.orders, "order")}
        </Link>
        <Link
          href={`/admin/customers/${c.id}#payments`}
          className="hover:underline"
        >
          Payments
        </Link>
        <Link
          href={`${here}&do=balance`}
          scroll={false}
          className="hover:underline"
        >
          Add an old unpaid balance
        </Link>
        <Link
          href={`${here}&do=merge`}
          scroll={false}
          className="hover:underline"
        >
          Merge a duplicate
        </Link>
      </div>
    </section>
  );
}

/** "11.8 kg Regular · ready 26 days", "· received Nov 17", "· washing". */
function orderNote(o: Profile["openOrders"][number], today: string) {
  if (o.kind === "balance_adjustment")
    return `Old balance${o.note ? ` · ${o.note}` : ""}`;
  const days = daysBetween(o.day, today);
  const where =
    o.status === "ready"
      ? `ready ${days <= 0 ? "today" : plural(days, "day")}`
      : o.status === "received"
        ? `received ${shortDate(o.day)}`
        : o.status === "washing"
          ? "washing"
          : `collected ${shortDate(o.day)}`;
  return o.load ? `${o.load} · ${where}` : where;
}
