'use client';
import { useEffect } from 'react';

export function PrintOnOpen({
  auto,
  label = 'Print',
  className = 'min-h-12 rounded-xl bg-white px-5 font-semibold ring-1 ring-black/15',
}: {
  auto: boolean;
  label?: string;
  className?: string;
}) {
  useEffect(() => {
    if (!auto) return;
    window.print();
    // Printed once: a reload or coming back to this screen mustn't print it again.
    const url = new URL(window.location.href);
    url.searchParams.delete('print');
    window.history.replaceState(window.history.state, '', url);
  }, [auto]);
  return (
    <button onClick={() => window.print()} className={className}>
      {label}
    </button>
  );
}
