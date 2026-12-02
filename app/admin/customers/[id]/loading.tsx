// One customer while they load: the stats and tables keep their places, the figures are greyed. Mirrors ./page.tsx.
import { Panel } from '@/ui/kit';
import { Bone, Loading, rows } from '@/ui/skeleton';

const heads = ['Order', 'Date', 'Status', 'Total', 'Paid', 'Due'];
// Sample values of each column's usual length: the auto table sizes its columns by them, as it does the real ones.
const samples = ['WUY-00000', '2026-00-00', 'Collected', '₱000.00', '₱000.00', '₱000.00'];

/** Grey the size of `text` without showing it. */
function Ghost({ text }: { text: string }) {
  return (
    <span aria-hidden="true" className="rounded-full bg-line/70 text-transparent motion-safe:animate-pulse">
      {text}
    </span>
  );
}

function TableSkeleton({ n }: { n: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="text-black/60">
          <tr>
            {heads.map((h, i) => (
              <th key={h} className={`py-2 ${i < 5 ? 'pr-3' : ''} ${i >= 3 ? 'text-right' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {rows(n, () => (
            <tr>
              {samples.map((text, i) => (
                <td key={i} className={`py-2 ${i < 5 ? 'pr-3' : ''} ${i >= 3 ? 'text-right' : ''}`}>
                  <Ghost text={text} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CustomerLoading() {
  return (
    <Loading label="the customer" className="space-y-4">
      <div>
        <span className="text-sm font-semibold text-brand-800">← Customers</span>
        <h1 className="text-2xl font-bold">
          <Bone w={12} />
        </h1>
        <p className="text-black/60">
          <Bone w={11} />
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {['Owes', 'Orders', 'Paid in total'].map((label) => (
          <div key={label} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
            <p className="text-sm text-black/60">{label}</p>
            <p className="mt-1 text-2xl font-bold">
              <Bone w={6} />
            </p>
          </div>
        ))}
      </div>
      <Panel title="Open orders">
        <TableSkeleton n={2} />
      </Panel>
      <Panel title="Order history">
        <TableSkeleton n={8} />
      </Panel>
      <Panel title="Payments">
        <ul className="divide-y divide-black/5 text-sm">
          {rows(4, () => (
            <li className="flex justify-between gap-3 py-2">
              <Bone w={40} />
              <span className="font-semibold">
                <Bone w={7} />
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </Loading>
  );
}
