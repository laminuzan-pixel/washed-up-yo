import Link from 'next/link';
import { manilaDateTime } from '@/domain/time';
import { listDevices } from '@/modules/identity';
import { listSyncProblems } from '@/modules/sync';
import { requireOwner } from '@/server/session';
import { DisconnectDevice, RegisterDeviceForm, ResolveSyncProblem } from '../settings/setup-forms';
import { count, Dialog, s, SetupPage, u } from '../settings/setup-ui';

const PATH = '/admin/device';

type Device = Awaited<ReturnType<typeof listDevices>>[number];

/** Last sync, with the waiting changes the tablet last reported: synced 2 minutes ago means little with 30 still on it. */
function SyncState({ device: d, now }: { device: Device; now: Date }) {
  if (!d.lastSeenAt) return <span className={`${s.pill} ${s.pillWarn}`}>Not synced yet</span>;
  const quiet = now.getTime() - d.lastSeenAt.getTime() > 5 * 60_000;
  const synced = d.lastSyncAt ? `Last synced ${manilaDateTime(d.lastSyncAt)}` : 'Never fully synced';
  return (
    <span className="mt-1 flex flex-col gap-0.5 text-sm">
      <span className={`${s.pill} ${d.waitingChanges ? s.pillWarn : quiet ? '' : s.pillOk} w-fit`}>
        {d.waitingChanges ? `${count(d.waitingChanges, 'change')} waiting on the tablet` : quiet ? 'Offline' : 'All changes received'}
      </span>
      <span>{synced}</span>
      {quiet && <span>Last seen {manilaDateTime(d.lastSeenAt)}</span>}
    </span>
  );
}

/** The tablets that run the counter, who is at each, and setting this browser up as one. */
export default async function DevicePage({ searchParams }: { searchParams: Promise<{ do?: string }> }) {
  const { db, now } = await requireOwner();
  const q = await searchParams;
  const [devices, problems] = await Promise.all([listDevices(db, now), listSyncProblems(db)]);
  return (
    <SetupPage current={PATH} sub="The tablet at the counter">
      <section className={s.card} aria-label="Shop device">
        <div className={u.this}>
          <p>
            <b>Is this the shop tablet?</b>Set it up once, on the tablet itself. It signs you out here and shows only the counter screens; staff use their PIN. Owner pages stay behind your own login.
          </p>
          <Link href={`${PATH}?do=register`} scroll={false} className={`${s.btn} ${s.primary}`}>
            Use this browser as the shop device
          </Link>
        </div>
        <div>
          <div className={`${s.thead} ${u.theadD}`} aria-hidden="true">
            <span>Device</span>
            <span>Set up</span>
            <span>Right now</span>
            <span />
          </div>
          {devices.map((d) => (
            <div key={d.id} className={u.drow}>
              <span className={u.dWho}>
                <span className={u.dIc} aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="4" y="3" width="16" height="18" rx="2" />
                    <path d="M11 18h2" />
                  </svg>
                </span>
                {d.name}
              </span>
              <span className={u.dMeta}>
                Set up {manilaDateTime(d.createdAt)} by {d.by}
              </span>
              <span className={u.dNow}>
                <span className={`${s.pill} ${d.atCounter ? s.pillOk : ''}`}>{d.atCounter ? `${d.atCounter.split(' ')[0]} is at it` : 'Nobody at it'}</span>
                <SyncState device={d} now={now} />
              </span>
              <span className={u.dAct}>
                <DisconnectDevice id={d.id} name={d.name} addedOn={manilaDateTime(d.createdAt)} />
              </span>
            </div>
          ))}
          {devices.length === 0 && <p className={s.empty}>No connected devices. Set up the shop tablet from the tablet itself.</p>}
        </div>
        <p className={s.hint}>
          The shop has one tablet. It keeps working without internet and syncs when it can; connecting a new one disconnects the old. Disconnect a tablet that was lost, sold or replaced from any phone or computer.
        </p>
      </section>

      {problems.length > 0 && (
        <section className={s.card} aria-label="Sync problems">
          <div className={u.cardhead}>
            <div>
              <h2 className={s.cardTitle}>Sync problems</h2>
              <p>Work the tablet did offline that clashed with a change here, or something to check. Fix it where it belongs (the order, the drawer, attendance), then mark it resolved.</p>
            </div>
          </div>
          <div>
            {problems.map((p) => (
              <div key={p.id} className={u.drow}>
                <span className={u.dWho}>
                  <span className={`${s.pill} ${p.kind === 'refused' ? s.pillBad : s.pillWarn}`}>{p.kind === 'refused' ? 'Not applied' : 'Check'}</span>
                  {p.title}
                </span>
                <span className={u.dMeta}>
                  {p.detail ? `${p.detail} ` : ''}
                  {p.command === 'clock' ? `Found ${manilaDateTime(p.at)}.` : `${p.by}, ${manilaDateTime(p.at)} on the tablet.`}
                </span>
                <span className={u.dAct}>
                  <ResolveSyncProblem id={p.id} title={p.title} />
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {q.do === 'register' && (
        <Dialog title="Use this browser as the shop device" closeHref={PATH}>
          <RegisterDeviceForm closeHref={PATH} />
        </Dialog>
      )}
    </SetupPage>
  );
}
