'use client';
// Keyboard for the link-driven dialogs: Escape closes (goes to `closeHref`), Tab stays inside the open dialog.
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function DialogKeys({ closeHref }: { closeHref: string }) {
  const router = useRouter();
  useEffect(() => {
    const box = () => document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    const items = () => [...(box()?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!box()?.contains(document.activeElement)) items()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        router.replace(closeHref, { scroll: false });
      } else if (e.key === 'Tab') {
        const all = items();
        if (!all.length) return;
        const [first, last] = [all[0], all[all.length - 1]];
        const at = document.activeElement;
        if (e.shiftKey ? at === first || !box()?.contains(at) : at === last || !box()?.contains(at)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closeHref, router]);
  return null;
}
