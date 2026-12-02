// Customers while they load: the directory beside a profile, laid out as page.tsx and directory.tsx lay them out.
import { Icon } from '@/ui/icons';
import { Block, Bone, Loading, rows } from '@/ui/skeleton';

const stat = 'min-w-0 rounded-xl bg-surface p-3';
const statLabel = 'text-[13px] font-semibold text-ink-muted';
const statValue = 'mt-0.5 block font-display text-[22px] leading-7 font-semibold';

export default function CustomersLoading() {
  return (
    <Loading label="customers" className="space-y-4 lg:space-y-5">
      <div>
        <h1 className="font-display text-3xl font-semibold lg:text-4xl">Customers</h1>
        <p className="mt-0.5 font-semibold text-ink-muted">
          <Bone w={36} />
        </p>
      </div>

      <div className="grid gap-4 lg:min-h-[640px] lg:grid-cols-[380px_minmax(0,1fr)]">
        <section className="flex min-w-0 flex-col gap-3 self-start rounded-2xl border border-line bg-white p-4 shadow-sm lg:self-stretch lg:[contain:size]">
          <div className="relative flex min-h-11 items-center rounded-xl border border-line-strong bg-white pl-[38px] text-base text-ink-muted">
            <Icon name="search" className="absolute top-1/2 left-3 size-[18px] -translate-y-1/2" />
            Name or phone
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['Everyone', 'Owe money', 'No phone'].map((label, i) => (
              <span key={label} className={`flex min-h-10 items-center rounded-full border-[1.5px] px-3.5 text-sm font-bold ${i === 0 ? 'border-navy bg-navy text-white' : 'border-line-strong bg-white'}`}>
                {label} · <Bone w={2} className="ml-1" />
              </span>
            ))}
          </div>
          <div className="-mx-2 max-h-[480px] min-h-0 overflow-hidden px-2 lg:max-h-none lg:flex-1">
            {rows(2, () => (
              <div>
                <p className="px-2 pt-2 pb-1 text-xs font-bold">
                  <Bone w={1.5} />
                </p>
                {rows(4, () => (
                  <div className="grid min-h-14 grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl p-2">
                    <Block className="row-span-2 size-10 rounded-full" />
                    <span className="font-bold">
                      <Bone w={12} />
                    </span>
                    <span className="col-start-2 text-[13px]">
                      <Bone w={20} />
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>

        {/* The profile panel shows beside the list on desktop only; on a phone it opens once a name is tapped. */}
        <section className="grid min-w-0 content-start gap-5 rounded-2xl border border-line bg-white p-4 shadow-sm max-lg:hidden">
          <div className="flex flex-wrap items-center gap-4">
            <Block className="size-16 rounded-full" />
            <div className="min-w-0 flex-[1_1_180px]">
              <h2 className="font-display text-[28px] leading-8 font-semibold">
                <Bone w={10} />
              </h2>
              <p className="mt-0.5 font-semibold">
                <Bone w={12} />
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Block className="h-11 w-[82px]" />
              <Block className="h-11 w-[78px]" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {['Owes', 'Orders', 'Last visit'].map((label, i) => (
              <div key={label} className={`${stat} ${i === 0 ? 'col-span-2 bg-warning-100 sm:col-span-1' : ''}`}>
                <p className={statLabel}>{label}</p>
                <b className={statValue}>
                  <Bone w={5} />
                </b>
                {i === 2 && (
                  <small className="block text-[13px] font-semibold">
                    <Bone w={6} />
                  </small>
                )}
              </div>
            ))}
          </div>

          {/* The first profile is whoever owes most, so it usually opens with what to collect. */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-warning-100 px-4 py-3">
            <p className="flex-[1_1_220px] text-[15px] leading-5">
              <b>
                <Bone w={14} />
              </b>
              <span className="block text-[13px]">
                <Bone w={30} /> <Bone w={24} />
              </span>
            </p>
            <Block className="min-h-11 w-[220px] bg-white/70" />
          </div>

          <div>
            <h3 className="mb-1 font-bold">Open orders</h3>
            {rows(3, () => (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-line py-3 last:border-b-0">
                <span className="font-mono text-sm">
                  <Bone w={9} />
                </span>
                <span className="text-right font-bold">
                  <Bone w={7} />
                </span>
                <span className="text-[13px]">
                  <Bone w={24} />
                </span>
                <span className="justify-self-end">
                  <span className="inline-flex rounded-full bg-glass-100 px-2.5 py-0.5 text-xs leading-[18px]">
                    <Bone w={5} />
                  </span>
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm font-bold text-soap/60">
            <span>
              All <Bone w={6} />
            </span>
            <span>Payments</span>
            <span>Add an old unpaid balance</span>
            <span>Merge a duplicate</span>
          </div>
        </section>
      </div>
    </Loading>
  );
}
