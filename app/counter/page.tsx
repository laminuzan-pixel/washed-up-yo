import { CounterApp } from './counter-app';

/** The whole counter, on the tablet's own copy of the data: every screen works without internet. */
export default function CounterPage() {
  return <CounterApp />;
}
