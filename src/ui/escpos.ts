// ESC/POS receipt builder for thermal printers. Framework-free; runs on server and client.

/** Characters per line in the printer's default font (Font A). */
export const PAPER_COLUMNS = { '58': 32, '80': 48 } as const;
export type Paper = keyof typeof PAPER_COLUMNS;

/** The printer's default code page (CP437) has no ₱, ×, curly quotes or accents: fold to plain ASCII. */
export function toAscii(text: string) {
  return text
    .replace(/₱/g, 'P')
    .replace(/€/g, 'EUR')
    .replace(/×/g, 'x')
    .replace(/[·•−–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[​-‍⁠﻿]/g, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '?');
}

/** Word-wraps to `width` columns; a word longer than a line is cut. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = '';
    }
    while (word.length > width) {
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

const ESC = 0x1b;
const GS = 0x1d;

/**
 * A receipt `columns` wide. Chain calls, then take `.bytes()`:
 *   receipt(32).center().bold().para(shop).bold(false).rule().row("Total", "P120").feed(4).bytes()
 * Text is folded to ASCII. Styles stay on until changed.
 */
export function receipt(columns: number) {
  const out: number[] = [ESC, 0x40]; // initialize
  let width = columns;
  const push = (lines: string[]) => lines.forEach((l) => out.push(...Array.from(toAscii(l), (c) => c.charCodeAt(0)), 0x0a));
  const r = {
    left: () => (out.push(ESC, 0x61, 0), r),
    center: () => (out.push(ESC, 0x61, 1), r),
    bold: (on = true) => (out.push(ESC, 0x45, on ? 1 : 0), r),
    /** Double width and height: half the columns per line (para, row and rule follow). */
    big: (on = true) => (out.push(GS, 0x21, on ? 0x11 : 0), (width = on ? columns >> 1 : columns), r),
    /** A paragraph, word-wrapped; `indent` spaces before each line. */
    para: (text: string, indent = 0) => (push(wrap(toAscii(text), width - indent).map((l) => ' '.repeat(indent) + l)), r),
    /** `left` word-wrapped, with `right` flush right on its first line (item + price). */
    row: (left: string, right: string) => {
      const rt = toAscii(right);
      const lines = wrap(toAscii(left), width - rt.length - 1);
      lines[0] = lines[0].padEnd(width - rt.length) + rt;
      return push(lines), r;
    },
    rule: (char = '-') => (push([char.repeat(width)]), r),
    blank: () => (push(['']), r),
    /** Feed `n` lines: past a portable printer's tear bar. */
    feed: (n = 4) => (out.push(ESC, 0x64, n), r),
    bytes: () => Uint8Array.from(out),
  };
  return r;
}
