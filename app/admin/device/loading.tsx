// Setup › Shop device while it loads. Mirrors app/admin/device/page.tsx: one tablet, so one row.
import { Block, Bone, Loading } from '@/ui/skeleton';
import { s, SetupPage, t, u } from '../settings/setup-ui';

export default function DeviceLoading() {
  return (
    <Loading label="shop device">
      <SetupPage current="/admin/device" sub="The tablet at the counter">
        <section className={s.card}>
          <div className={u.this}>
            <p>
              <b>Is this the shop tablet?</b>Set it up once, on the tablet itself. It signs you out here and shows only the counter screens; staff use their PIN. Owner pages stay behind your own login.
            </p>
            <span className={`${s.btn} ${s.primary}`}>Use this browser as the shop device</span>
          </div>
          <div>
            <div className={`${s.thead} ${u.theadD}`}>
              <span>Device</span>
              <span>Set up</span>
              <span>Right now</span>
              <span />
            </div>
            <div className={u.drow}>
              <span className={u.dWho}>
                <Block className="size-10 rounded-[12px]" />
                <Bone w={13} />
              </span>
              <span className={u.dMeta}>
                <Bone w={30} />
              </span>
              <span className={u.dNow}>
                <span className={s.pill}>
                  <Bone w={9} />
                </span>
                <span className="mt-1 flex flex-col gap-0.5 text-sm">
                  <span className={`${s.pill} w-fit`}>
                    <Bone w={14} />
                  </span>
                  <span>
                    <Bone w={26} />
                  </span>
                </span>
              </span>
              <span className={u.dAct}>
                <span className={`${t.mini} ${t.miniGhost}`}>Disconnect</span>
              </span>
            </div>
          </div>
          <p className={s.hint}>
            The shop has one tablet. It keeps working without internet and syncs when it can; connecting a new one disconnects the old. Disconnect a tablet that was lost, sold or replaced from any phone or computer.
          </p>
        </section>
      </SetupPage>
    </Loading>
  );
}
