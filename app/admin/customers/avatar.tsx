// A customer's initials in a ringed circle: amber when they owe, otherwise one of three soft tints picked from their id.
const tints = ['bg-aqua-100', 'bg-soap-100', 'bg-glass-100'];

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join('')
    .toUpperCase();

export function Avatar({ id, name, owes, large, small, className = '' }: { id: string; name: string; owes: boolean; large?: boolean; small?: boolean; className?: string }) {
  const tint = tints[[...id].reduce((t, ch) => t + ch.charCodeAt(0), 0) % tints.length];
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full border-2 border-navy font-display font-semibold text-ink ${large ? 'size-16 text-2xl' : small ? 'size-[34px] text-[13px]' : 'size-10 text-[15px]'} ${owes ? 'bg-warning-300' : tint} ${className}`}
    >
      {initials(name)}
    </span>
  );
}
