import { CounterApp } from './counter-app';

/** The whole counter, on the tablet's own copy of the data: every screen works without internet. */
export default async function CounterPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  // The screen asked for, so the first paint (before the tablet's copy opens) has that screen's shape.
  return <CounterApp view={(await searchParams).v} />;
}
