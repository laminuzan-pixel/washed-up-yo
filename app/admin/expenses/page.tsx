import Link from 'next/link';
import { Fragment } from 'react';
import { EXPENSE_GROUPS } from '@/db/schema';
import { peso } from '@/domain/money';
import { manilaDay } from '@/domain/time';
import { listCategories, listExpenses, type ExpenseRow } from '@/modules/expenses';
import { listOwners } from '@/modules/identity';
import { requireOwner } from '@/server/session';
import { editExpenseAction, recordExpenseAction } from '../actions';
import { Filters } from '../money/money-client';
import { byDay, DatesForm, dayLabel, hrefWith, MoneyPage, periodLinks, periodOf, plural, rangeLabel, s, Total } from '../money/money-ui';
import { Dialog } from '../staff/staff-ui';
import { EditExpense, NewExpense } from './edit-expense';

const PATH = '/admin/expenses';
type Search = { period?: string; from?: string; to?: string; group?: string; paidBy?: string; missingOr?: string; new?: string; edit?: string };
const noOr = (e: ExpenseRow) => !e.orInvoiceNo;

/** Expenses as a statement, day by day, with what the shop paid, what owners paid personally, and receipts still to chase. */
export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const period = periodOf(q, today);
  const [categories, owners, inPeriod, thisMonth] = await Promise.all([
    listCategories(db),
    listOwners(db),
    listExpenses(db, period),
    listExpenses(db, { from: `${today.slice(0, 7)}-01`, to: today, missingOr: true }),
  ]);
  const group = q.group && (EXPENSE_GROUPS as readonly string[]).includes(q.group) ? q.group : undefined;
  const paidBy = q.paidBy === 'shop' || owners.some((o) => q.paidBy === `owner:${o.id}`) ? q.paidBy : undefined;
  const miss = q.missingOr === '1';
  const expenses = inPeriod.filter((e) => (!group || e.group === group) && (!paidBy || e.paidBy === paidBy) && (!miss || noOr(e)));
  const missing = inPeriod.filter(noOr);
  const total = (list: ExpenseRow[]) => list.reduce((t, e) => t + e.amount, 0);
  const fromShop = total(expenses.filter((e) => e.paidBy === 'shop'));

  const payers = [
    { value: 'shop:cash', label: 'Shop cash' },
    { value: 'shop:gcash', label: 'Shop GCash' },
    ...owners.map((o) => ({ value: `owner:${o.id}`, label: `${o.name} (personally)` })),
  ];
  const cur = { period: q.period, from: q.from, to: q.to, group, paidBy, missingOr: miss ? '1' : undefined };
  const here = hrefWith(PATH, cur);
  const newHref = hrefWith(PATH, cur, { new: q.new ? undefined : '1' });
  const periods = periodLinks(PATH, cur, period.key);
  const link = (change: Record<string, string | undefined>, on: boolean, label: string) => ({ label, href: hrefWith(PATH, cur, change), on });
  const groups = [link({ group: undefined }, !group, 'Every group'), ...EXPENSE_GROUPS.map((g) => link({ group: g }, group === g, g))];
  const paids = [
    link({ paidBy: undefined }, !paidBy, 'Paid by anyone'),
    link({ paidBy: 'shop' }, paidBy === 'shop', 'Shop cash or GCash'),
    ...owners.map((o) => link({ paidBy: `owner:${o.id}` }, paidBy === `owner:${o.id}`, `${o.name} personally`)),
  ];
  const tags = [
    ...(period.key !== 'this' ? [{ label: periods.find((p) => p.on)!.label, href: hrefWith(PATH, cur, { period: undefined, from: undefined, to: undefined }) }] : []),
    ...(group ? [{ label: group, href: hrefWith(PATH, cur, { group: undefined }) }] : []),
    ...(paidBy ? [{ label: paids.find((p) => p.on)!.label, href: hrefWith(PATH, cur, { paidBy: undefined }) }] : []),
    ...(miss ? [{ label: 'Missing OR', href: hrefWith(PATH, cur, { missingOr: undefined }) }] : []),
  ];
  const record = (label: string) => (
    <Link href={newHref} scroll={false} className={`${s.btn} ${s.primary}`}>
      {label}
    </Link>
  );
  const editing = q.edit ? (expenses.find((e) => e.id === q.edit) ?? (await listExpenses(db, {})).find((e) => e.id === q.edit)) : undefined;

  return (
    <MoneyPage current={PATH} sub={rangeLabel(period)} missing={thisMonth.length}>
      <section className={s.card} aria-label="Expenses">
        <Filters
          title="Filter expenses"
          sections={[
            { title: 'Period', options: periods },
            { title: 'Group', options: groups },
            { title: 'Paid from', options: paids },
            { title: 'Receipt', options: [link({ missingOr: undefined }, !miss, 'Any'), link({ missingOr: '1' }, miss, `Missing an OR · ${missing.length}`)] },
          ]}
          tags={tags}
          idle="this month, every expense"
          show={`Show ${plural(expenses.length, 'expense')}`}
          clearHref={PATH}
        >
          {record('Record an expense')}
          <a className={s.btn} href={`/admin/export?${new URLSearchParams({ report: 'expenses', from: period.from, to: period.to })}`}>
            Export to Excel
          </a>
        </Filters>
        <DatesForm path={PATH} period={period} keep={{ group, paidBy, missingOr: cur.missingOr }} />

        <div className={s.totals}>
          <Total label="Spent" value={peso(total(expenses))} note={plural(expenses.length, 'expense')} />
          <Total label="From the shop" value={peso(fromShop)} note="drawer and GCash" />
          <Total label="Owners paid personally" value={peso(total(expenses) - fromShop)} note="added to their balance" />
          <Total label="Missing an OR" value={peso(total(missing))} note={`${plural(missing.length, 'receipt')} to chase`} warn />
        </div>

        <div>
          <div className={`${s.thead} ${s.theadE}`} aria-hidden="true">
            <span>What</span>
            <span>Category</span>
            <span>Paid from</span>
            <span>OR / Invoice</span>
            <span className={s.r}>Amount</span>
            <span />
          </div>
          {byDay(expenses, (e) => e.businessDay).map((d) => (
            <Fragment key={d.day}>
              <div className={s.day}>
                {dayLabel(d.day)}
                <span>{peso(total(d.rows))}</span>
              </div>
              {d.rows.map((e) => (
                <div key={e.id} className={s.erow}>
                  <span className={s.eWhat}>
                    {e.description || e.categoryName}
                    {e.supplier && <small>{e.supplier}</small>}
                  </span>
                  <span className={s.eCat}>
                    {e.categoryName}
                    <small>{e.group}</small>
                  </span>
                  <span className={s.ePaid}>{e.paidBy === 'shop' ? e.paidByName : `${e.paidByName} (personally)`}</span>
                  <span className={s.eOr}>
                    {e.orInvoiceNo || <span className={`${s.pill} ${s.pillWarn}`}>Missing</span>}
                    {e.receiptKey && (
                      <a className={`${s.link} ${s.eRcpt}`} href={`/admin/expenses/receipt/${e.id}`} target="_blank" rel="noopener">
                        View receipt
                      </a>
                    )}
                  </span>
                  <span className={`${s.eAmt} ${s.amt}`}>{peso(e.amount)}</span>
                  <Link className={`${s.eEdit} ${s.link}`} href={hrefWith(PATH, cur, { edit: e.id })} scroll={false}>
                    Edit
                  </Link>
                </div>
              ))}
            </Fragment>
          ))}
          {expenses.length === 0 && <p className={s.empty}>No expenses match these filters.</p>}
          <div className={s.foot}>
            <span>{plural(expenses.length, 'expense')}</span>
            <span className={s.amt}>{peso(total(expenses))}</span>
          </div>
        </div>
      </section>
      {q.new && (
        <Dialog title="Record an expense" closeHref={here} wide>
          <NewExpense categories={categories} payers={payers} action={recordExpenseAction} closeHref={here} />
        </Dialog>
      )}
      {editing && (
        <Dialog title="Edit expense" closeHref={here} wide>
          <EditExpense expense={editing} categories={categories} payers={payers} action={editExpenseAction} closeHref={here} />
        </Dialog>
      )}
    </MoneyPage>
  );
}
