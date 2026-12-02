// Loading stand-ins for the Staff and Owners pages, built from the same classes as Total and Avatar.
import { Bone } from '@/ui/skeleton';
import { s } from '../money/money-ui';

/** A Total tile with its label kept when the page always shows it, and the figures greyed. Several Bones wrap like words. */
export function TotalSkeleton({ label, value = 7, note = 16 }: { label?: React.ReactNode; value?: number; note?: React.ReactNode }) {
  return (
    <div className={s.total}>
      <p>{label ?? <Bone w={12} />}</p>
      <b>
        <Bone w={value} />
      </b>
      <small>{typeof note === 'number' ? <Bone w={note} /> : note}</small>
    </div>
  );
}

/** A small Avatar's ringed circle with no initials. */
export const AvatarSkeleton = () => <span aria-hidden="true" className="grid size-[34px] shrink-0 rounded-full border-2 border-line bg-sunken motion-safe:animate-pulse" />;
