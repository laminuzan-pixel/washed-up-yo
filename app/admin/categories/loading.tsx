// Setup › Expense categories while it loads. Mirrors app/admin/categories/page.tsx.
import { Fragment } from 'react';
import { EXPENSE_GROUPS } from '@/db/schema';
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { s, SetupPage, u } from '../settings/setup-ui';

// The categories each group starts with.
const PER_GROUP = [1, 4, 2, 3, 2, 6];

export default function CategoriesLoading() {
  return (
    <Loading label="expense categories">
      <SetupPage current="/admin/categories" sub="How expenses are grouped in reports" actions={<span className={`${s.btn} ${s.primary}`}>Add a category</span>}>
        <section className={s.card}>
          <p className={`${s.hint} ${u.hint15}`}>Reports group expenses into these six groups. Renaming or moving a category takes all its expenses with it.</p>
          <div>
            <div className={`${s.thead} ${u.theadC}`}>
              <span>Category</span>
              <span className={s.r}>Expenses this month</span>
              <span className={s.r}>Spent this month</span>
              <span />
            </div>
            {/* Group names are fixed; rows per group as the shop was set up (empty groups sort last in the real page). */}
            {EXPENSE_GROUPS.map((g, i) => (
              <Fragment key={g}>
                <div className={s.day}>
                  <span>{g}</span>
                  <span>
                    <PesoBone w={22} />
                  </span>
                </div>
                {rows(PER_GROUP[i] ?? 2, () => (
                  <div className={u.crow}>
                    <span className={u.cName}>
                      <Bone w={12} />
                    </span>
                    <span className={u.cCount}>
                      <Bone w={10} />
                    </span>
                    <span className={u.cSpent}>
                      <PesoBone w={6} />
                    </span>
                    <span className={u.cEdit}>
                      <span className={s.link}>Edit</span>
                    </span>
                  </div>
                ))}
              </Fragment>
            ))}
          </div>
        </section>
      </SetupPage>
    </Loading>
  );
}
