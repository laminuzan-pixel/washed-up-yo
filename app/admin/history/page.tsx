import { manilaDateTime, manilaDay } from '@/domain/time';
import { describeHistory, listHistory } from '@/modules/history';
import { requireOwner } from '@/server/session';
import { Filters } from '../money/money-client';
import { hrefWith, missingOrCount, MoneyPage, plural, s } from '../money/money-ui';

const PATH = '/admin/history';
const RECORDS = [
  ['expense', 'Expenses'],
  ['payment', 'Payments'],
  ['attendance', 'Attendance'],
] as const;

/** Every edit to a money record: who, when, why, and the values before and after. Append-only. */
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ record?: string }> }) {
  const { db, now } = await requireOwner();
  const { record: r } = await searchParams;
  const record = RECORDS.some(([k]) => k === r) ? r : undefined;
  const [all, missing] = await Promise.all([listHistory(db, {}).then((rows) => describeHistory(db, rows)), missingOrCount(db, manilaDay(now))]);
  const rows = record ? all.filter((x) => x.entity === record) : all;
  const options = [{ key: undefined, label: 'Everything' }, ...RECORDS.map(([k, label]) => ({ key: k as string, label }))].map((o) => ({
    ...o,
    href: hrefWith(PATH, {}, { record: o.key }),
    on: o.key === record,
  }));
  const picked = options.find((o) => o.on && o.key);

  return (
    <MoneyPage current={PATH} sub="Edits to money records, newest first" missing={missing}>
      <section className={s.card} aria-label="Change history">
        <p className={s.intro}>Every edit to a money record: who, when, why, and the values before and after. Entries can’t be changed or deleted.</p>
        <Filters
          title="Filter changes"
          sections={[{ title: 'Record', options }]}
          tags={picked ? [{ label: picked.label, href: PATH }] : []}
          idle="every change"
          show={`Show ${plural(rows.length, 'change')}`}
          clearHref={PATH}
        />
        {rows.length === 0 ? (
          <p className={s.empty}>No edits yet.</p>
        ) : (
          <div>
            <div className={`${s.thead} ${s.theadH}`} aria-hidden="true">
              <span>When · who</span>
              <span>Record</span>
              <span>What changed</span>
              <span>Reason</span>
            </div>
            {rows.map((h) => (
              <div key={h.id} className={s.hrow}>
                <span className={s.hRec}>
                  {h.record}
                  <small>{h.name}</small>
                </span>
                <ul className={s.hCh}>
                  {h.changes.map((c) => (
                    <li key={c.field}>
                      <span>{c.field}:</span> <s className={s.was}>{c.before}</s> → <b>{c.after}</b>
                    </li>
                  ))}
                </ul>
                <span className={h.reason ? s.hWhy : `${s.hWhy} ${s.none} ${s.hWhyNone}`}>{h.reason ?? 'No reason needed: same day, before cash was closed'}</span>
                <span className={s.hMeta}>
                  {manilaDateTime(new Date(h.createdAt))} · {h.by}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </MoneyPage>
  );
}
