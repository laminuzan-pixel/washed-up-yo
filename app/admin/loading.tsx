// Today while it loads: the page's own layout and headings, with the figures greyed. Mirrors app/admin/page.tsx.
import { Block, Bone, Loading, rows } from '@/ui/skeleton';
import { StageStepsSkeleton } from './stage-steps';

const card = 'min-w-0 rounded-2xl border border-line bg-white p-4 shadow-sm lg:p-5';
const cardTitle = 'mb-3 flex items-center justify-between gap-2 text-lg font-bold';
const tableCols = 'lg:grid-cols-[minmax(0,1.6fr)_120px_minmax(0,2fr)_110px_110px_190px]';
const field = 'mt-1 min-h-12 rounded-xl';

export default function TodayLoading() {
  return (
    <Loading label="Today" className="space-y-4 lg:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid justify-items-start gap-1.5">
          <div>
            <h1 className="font-display text-3xl font-semibold lg:text-4xl">Today</h1>
            <p className="font-semibold text-ink-muted">
              <Bone w={18} />
            </p>
          </div>
          <span className="flex min-h-9 items-center gap-2 rounded-full bg-success-100 px-3.5 text-sm font-bold">
            <span className="size-2 rounded-full bg-line-strong" aria-hidden="true" />
            <Bone w={11} />
          </span>
        </div>
        <span className="flex min-h-11 items-center rounded-xl bg-white px-5 font-semibold text-ink-muted ring-1 ring-line-strong">Add expense</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${card} grid gap-x-10 gap-y-3 lg:col-span-2 lg:grid-cols-[auto_1fr] lg:items-center`}>
          <div>
            <p className="text-xs font-bold tracking-wider text-ink-muted uppercase">Sales so far</p>
            <p className="font-display text-4xl font-bold">
              <Bone w={8} />
            </p>
            <p className="font-semibold text-ink-muted">
              <Bone w={25} />
            </p>
          </div>
          <div>
            <div className="h-3.5 rounded-full border-2 border-navy bg-sunken" />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {['Cash', 'GCash', 'Not paid yet'].map((label, i) => (
                <p key={label} className="text-[13px] font-semibold text-ink-muted">
                  <span className={`mr-1.5 inline-block size-2.5 rounded-full border-[1.5px] border-navy ${['bg-soap', 'bg-aqua', 'bg-warning-100'][i]}`} aria-hidden="true" />
                  {label}
                  <b className="block text-[17px]">
                    <Bone w={8} />
                  </b>
                </p>
              ))}
            </div>
          </div>
        </section>

        <section className={card}>
          <h2 className={cardTitle}>Needs you</h2>
          <div className="grid gap-2">
            {rows(4, () => (
              <div className="flex min-h-11 items-center gap-3 rounded-xl bg-surface p-3">
                <Block className="size-9 shrink-0 rounded-full" />
                <span className="min-w-0 flex-1 leading-5">
                  <b className="block">
                    <Bone w={16} /> <Bone w={12} />
                  </b>
                  <span className="text-[13px]">
                    <Bone w={14} /> <Bone w={10} />
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className={`${card} order-last lg:order-none`}>
          <h2 className={cardTitle}>Quick expense</h2>
          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium">What for</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {/* The shop's usual first six categories and More…, by their names' lengths. */}
                {[9, 10, 9, 18, 12, 21, 5].map((w, i) => (
                  <Block key={i} className="min-h-11 text-sm" style={{ width: `calc(${w}ch + 26px)` }} />
                ))}
              </div>
            </div>
            <div className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <div>
                <span className="text-sm font-medium">Amount (₱)</span>
                <Block className={field} />
              </div>
              <div>
                <span className="text-sm font-medium">Paid from</span>
                <Block className={field} />
              </div>
              <Block className="min-h-12 sm:mt-6 sm:w-[78px]" />
            </div>
            <details className="group">
              <summary className="text-sm font-bold text-brand-800">+ Add details or OR number</summary>
            </details>
          </div>
        </section>

        <section className={`${card} lg:col-span-2`}>
          <h2 className={cardTitle}>Orders</h2>
          <StageStepsSkeleton current="ready" />
          <p className="mt-3 text-[13px] font-semibold text-ink-muted">
            <Bone w={20} />
          </p>
          <div>
            <div className={`hidden gap-3 border-b-2 border-line py-2.5 text-xs font-bold tracking-wider text-ink-muted uppercase lg:grid ${tableCols}`}>
              <span>Customer</span>
              <span>Order</span>
              <span>Load</span>
              <span>Waiting</span>
              <span className="text-right">Total</span>
              <span className="text-right">Payment</span>
            </div>
            {rows(8, () => (
              <div className={`grid grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 border-b border-line py-3 [grid-template-areas:'name_name_name_amt'_'load_load_load_pay'_'no_age_._.'] last:border-b-0 lg:items-center lg:gap-3 lg:[grid-template-areas:'name_no_load_age_amt_pay'] ${tableCols}`}>
                <span className="font-bold [grid-area:name]">
                  <Bone w={14} />
                </span>
                <span className="font-mono text-[13px] [grid-area:no]">
                  <Bone w={9} />
                </span>
                <span className="text-sm [grid-area:load]">
                  <Bone w={22} />
                </span>
                <span className="[grid-area:age]">
                  <span className="rounded-full bg-glass-100 px-2 py-px text-xs">
                    <Bone w={6} />
                  </span>
                </span>
                <span className="text-right font-bold [grid-area:amt]">
                  <Bone w={7} />
                </span>
                <span className="justify-self-end [grid-area:pay]">
                  <span className="rounded-full bg-glass-100 px-2.5 py-0.5 text-xs">
                    <Bone w={5} />
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Loading>
  );
}
