// Orders while they load: the page's own layout and headings, with the figures greyed. Mirrors page.tsx and orders-table.tsx.
import { Icon } from '@/ui/icons';
import { Block, Bone, Loading, rows } from '@/ui/skeleton';
import { StageStepsSkeleton } from '../stage-steps';

const cols = 'lg:grid-cols-[44px_minmax(0,1.4fr)_104px_minmax(0,1.8fr)_92px_96px_176px_150px] lg:gap-3';

export default function OrdersLoading() {
  return (
    <Loading label="orders" className="space-y-4 lg:space-y-5">
      <div>
        <h1 className="font-display text-3xl font-semibold lg:text-4xl">Orders</h1>
        <p className="font-semibold text-ink-muted">
          <Bone w={22} /> <Bone w={18} />
        </p>
      </div>

      <StageStepsSkeleton current="ready" />

      <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
          <div className="flex min-w-0 flex-[1_1_240px] items-center gap-2 rounded-xl border border-line-strong bg-white px-3 lg:max-w-sm">
            <Icon name="search" className="size-[18px] shrink-0 text-ink-muted" />
            <span className="flex min-h-11 items-center text-[15px] text-ink-muted">Order no., name or phone</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['All', 'Owes money', 'Over 2 weeks'].map((label, i) => (
              <span
                key={label}
                className={`flex min-h-10 items-center rounded-full border-[1.5px] px-3.5 text-sm font-bold ${i === 0 ? 'border-navy bg-navy text-white' : 'border-line-strong bg-white'}`}
              >
                {label}
                <span className={`ml-1.5 min-w-[22px] rounded-full px-1.5 text-center text-xs leading-5 ${i === 0 ? 'bg-navy-hover' : 'bg-sunken'}`}>&nbsp;</span>
              </span>
            ))}
          </div>
          <span className="flex items-center gap-2 text-sm font-semibold text-ink-muted lg:ml-auto">
            Sort
            <span className="flex min-h-11 items-center gap-2 rounded-xl border border-line-strong bg-white px-3 text-[15px] font-semibold text-ink">
              Waiting longest
              <Icon name="chevron" className="size-4" />
            </span>
          </span>
        </div>
        <div>
          <div className={`hidden items-center border-b-2 border-line py-1.5 pr-4 pl-1.5 text-xs font-bold tracking-wider text-ink-muted uppercase lg:grid ${cols}`}>
            <span className="size-11" />
            <span>Customer</span>
            <span>Order</span>
            <span>Load</span>
            <span>Waiting</span>
            <span className="text-right">Total</span>
            <span className="text-right">Payment</span>
            <span className="text-right">Next step</span>
          </div>
          {rows(10, () => (
            <div
              className={`grid grid-cols-[44px_auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 border-b border-line py-2.5 pr-4 pl-1.5 [grid-template-areas:'chk_name_name_amt'_'chk_load_load_pay'_'chk_no_age_act'] last:border-b-0 lg:py-1.5 lg:[grid-template-areas:'chk_name_no_load_age_amt_pay_act'] ${cols}`}
            >
              <span className="grid size-11 place-items-center self-start [grid-area:chk] lg:self-center">
                <Block className="size-5 rounded" />
              </span>
              <span className="font-bold [grid-area:name]">
                <Bone w={13} />
              </span>
              <span className="font-mono text-xs [grid-area:no]">
                <Bone w={9} />
              </span>
              <span className="text-sm [grid-area:load]">
                <Bone w={20} />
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
                <span className="inline-flex rounded-full bg-glass-100 px-2.5 py-0.5 text-xs leading-[18px]">
                  <Bone w={6} />
                </span>
              </span>
              <span className="justify-self-end [grid-area:act]">
                <Block className="h-11 w-24" />
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
          <p className="text-sm font-semibold text-ink-muted">
            <Bone w={16} />
          </p>
          <div className="flex gap-1">
            {rows(4, () => (
              <Block className="h-11 w-11" />
            ))}
          </div>
        </div>
      </section>
    </Loading>
  );
}
