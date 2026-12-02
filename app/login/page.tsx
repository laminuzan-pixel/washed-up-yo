'use client';
// Owner sign in: the logo over a card, with a word for staff who land here from the counter.
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { authClient } from '@/ui/auth-client';
import { Grow } from '@/ui/motion';
import logo from '@/ui/washed-up-logo.webp';
import c from './login.module.css';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [failed, setFailed] = useState<{ title: string; detail: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setFailed(null);
    const { error } = await authClient.signIn.email({ email, password });
    if (error) {
      setPending(false);
      setPassword('');
      return setFailed(error.status === 401 ? { title: 'Wrong email or password', detail: 'Check both and try again.' } : { title: 'Couldn’t sign in', detail: error.message ?? 'Try again in a moment.' });
    }
    // Stays "Opening Today…" until the admin replaces this page.
    setDone(true);
    router.replace('/admin');
    router.refresh();
  }

  return (
    <div className={c.wrap}>
      <div className={c.root}>
        <main className={c.main}>
          <Image src={logo} alt="Washed Up Yo" preload sizes="180px" className={c.logo} />
          <section className={c.card} aria-labelledby="login-h">
            <h1 className={c.h1} id="login-h">
              Owner sign in
            </h1>
            <p className={c.sub}>The shop’s orders, money, staff and reports.</p>
            <form onSubmit={submit} className={c.form}>
              <label className={c.label}>
                Email
                <input className={c.input} type="email" autoComplete="username" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className={c.label}>
                Password
                <span className={c.pw}>
                  <input
                    className={c.input}
                    type={show ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={!!failed || undefined}
                    required
                  />
                  <button type="button" className={c.show} aria-pressed={show} aria-label="Show password" onClick={() => setShow((v) => !v)}>
                    {show ? 'Hide' : 'Show'}
                  </button>
                </span>
              </label>
              {failed && (
                <Grow>
                  <p className={c.err} role="alert">
                    <span className={c.errText}>
                      <b>{failed.title}</b>
                      {failed.detail}
                    </span>
                  </p>
                </Grow>
              )}
              <button type="submit" className={c.go} disabled={pending}>
                {done ? 'Opening Today…' : pending ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          </section>
          <p className={c.staff}>
            <b>Working the counter?</b> Staff clock in on the shop tablet with their PIN. There’s nothing to sign in to here.
          </p>
        </main>
      </div>
    </div>
  );
}
