// Change history while it loads: the intro, filters and table head are real; the edits are greyed. Mirrors ./page.tsx.
import { Bone, Loading, PesoBone, rows } from '@/ui/skeleton';
import { FiltersSkeleton, MoneyPage, s } from '../money/money-ui';

export default function HistoryLoading() {
  return (
    <Loading label="change history">
      <MoneyPage current="/admin/history" sub="Edits to money records, newest first" missing={0}>
        <section className={s.card}>
          <p className={s.intro}>Every edit to a money record: who, when, why, and the values before and after. Entries can’t be changed or deleted.</p>
          <FiltersSkeleton idle="every change" />
          <div>
            <div className={`${s.thead} ${s.theadH}`}>
              <span>When · who</span>
              <span>Record</span>
              <span>What changed</span>
              <span>Reason</span>
            </div>
            {rows(3, () => (
              <div className={s.hrow}>
                <span className={s.hRec}>
                  <Bone w={16} />
                  <small>
                    <Bone w={10} />
                  </small>
                </span>
                <ul className={s.hCh}>
                  <li>
                    <PesoBone w={22} />
                  </li>
                </ul>
                <span className={s.hWhy}>
                  <Bone w={18} />
                </span>
                <span className={s.hMeta}>
                  <Bone w={20} />
                </span>
              </div>
            ))}
          </div>
        </section>
      </MoneyPage>
    </Loading>
  );
}
