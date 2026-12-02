import Link from 'next/link';
import { Fragment } from 'react';
import { EXPENSE_GROUPS } from '@/db/schema';
import { peso } from '@/domain/money';
import { manilaDay } from '@/domain/time';
import { listCategories, listExpenses } from '@/modules/expenses';
import { requireOwner } from '@/server/session';
import { CategoryForm } from '../settings/setup-forms';
import { count, Dialog, s, SetupPage, u } from '../settings/setup-ui';

const PATH = '/admin/categories';

/** Categories under the six report groups, with this month's spend. Add and Edit open a dialog. */
export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ do?: string; id?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const today = manilaDay(now);
  const [categories, expenses] = await Promise.all([listCategories(db), listExpenses(db, { from: `${today.slice(0, 7)}-01`, to: today })]);
  const month = new Map<string, { n: number; spent: number }>();
  for (const e of expenses) {
    const m = month.get(e.categoryId) ?? { n: 0, spent: 0 };
    month.set(e.categoryId, { n: m.n + 1, spent: m.spent + e.amount });
  }
  // Groups that have categories first, in the report order; empty ones after.
  const groups = EXPENSE_GROUPS.map((g) => ({ name: g, cats: categories.filter((c) => c.group === g) })).sort((a, b) => Number(!a.cats.length) - Number(!b.cats.length));
  const editing = q.do === 'edit' ? categories.find((c) => c.id === q.id) : undefined;

  return (
    <SetupPage
      current={PATH}
      sub="How expenses are grouped in reports"
      actions={
        <Link href={`${PATH}?do=new`} scroll={false} className={`${s.btn} ${s.primary}`}>
          Add a category
        </Link>
      }
    >
      <section className={s.card} aria-label="Expense categories">
        <p className={`${s.hint} ${u.hint15}`}>Reports group expenses into these six groups. Renaming or moving a category takes all its expenses with it.</p>
        <div>
          <div className={`${s.thead} ${u.theadC}`} aria-hidden="true">
            <span>Category</span>
            <span className={s.r}>Expenses this month</span>
            <span className={s.r}>Spent this month</span>
            <span />
          </div>
          {groups.map((g) => {
            const spent = g.cats.reduce((n, c) => n + (month.get(c.id)?.spent ?? 0), 0);
            return (
              <Fragment key={g.name}>
                <div className={s.day}>
                  <span>{g.name}</span>
                  <span>{g.cats.length ? `${count(g.cats.length, 'category', 'categories')} · ${peso(spent)} this month` : 'no categories'}</span>
                </div>
                {g.cats.map((c) => (
                  <div key={c.id} className={u.crow}>
                    <span className={u.cName}>{c.name}</span>
                    <span className={u.cCount}>{count(month.get(c.id)?.n ?? 0, 'expense')}</span>
                    <span className={u.cSpent}>{peso(month.get(c.id)?.spent ?? 0)}</span>
                    <span className={u.cEdit}>
                      <Link className={s.link} href={`${PATH}?do=edit&id=${c.id}`} scroll={false}>
                        Edit
                      </Link>
                    </span>
                  </div>
                ))}
                {g.cats.length === 0 && <p className={u.groupEmpty}>{g.name === 'Salaries' ? 'Payroll counts here on its own; add a category only for other salary costs.' : 'Nothing here yet.'}</p>}
              </Fragment>
            );
          })}
        </div>
      </section>

      {q.do === 'new' && (
        <Dialog title="Add a category" closeHref={PATH}>
          <CategoryForm groups={EXPENSE_GROUPS} closeHref={PATH} />
        </Dialog>
      )}
      {editing && (
        <Dialog title={`Edit ${editing.name}`} closeHref={PATH} hint={`Its ${count(month.get(editing.id)?.n ?? 0, 'expense')} this month, and all earlier ones, move with it.`}>
          <CategoryForm key={editing.id} category={editing} groups={EXPENSE_GROUPS} closeHref={PATH} />
        </Dialog>
      )}
    </SetupPage>
  );
}
