import type { Metadata } from 'next';
import { Figtree, Fredoka } from 'next/font/google';
import { FeedbackProvider } from '@/ui/feedback';
import './globals.css';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree' });
const fredoka = Fredoka({ subsets: ['latin'], variable: '--font-fredoka' });
// Only the face itself, without Next's Arial-based fallback: neither face has ₱, and the design draws it with the
// system font. (Turbopack ignores adjustFontFallback: false, hence trimming the family.)
const faces = {
  '--font-figtree': figtree.style.fontFamily.split(',')[0],
  '--font-fredoka': fredoka.style.fontFamily.split(',')[0],
} as React.CSSProperties;

export const metadata: Metadata = { title: 'Washed Up Yo' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${figtree.variable} ${fredoka.variable}`} style={faces}>
      <body className="min-h-dvh font-sans antialiased">
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
