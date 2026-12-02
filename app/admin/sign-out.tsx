'use client';
import { useRouter } from 'next/navigation';
import { authClient } from '@/ui/auth-client';
import { Icon, type IconName } from '@/ui/icons';

/** Signs the owner out, then goes to `to`. "Back to counter" on the shop tablet uses it so no owner session is left there. */
export function SignOutButton({
  className,
  to = '/login',
  icon = 'signOut',
  children = 'Sign out',
}: {
  className: string;
  to?: string;
  icon?: IconName;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await authClient.signOut();
        router.replace(to);
      }}
    >
      <Icon name={icon} className="size-[18px]" />
      {children}
    </button>
  );
}
