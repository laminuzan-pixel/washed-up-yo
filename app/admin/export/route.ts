// Excel export for the ledger and every report: /admin/export?report=<name>&from=&to=
import { getDb } from '@/db';
import { manilaDay } from '@/domain/time';
import { getAuth } from '@/server/auth';
import { xlsxResponse } from '@/server/excel';
import { exportSheets, type ReportName } from '@/modules/exports';

export async function GET(req: Request) {
  const session = await getAuth().api.getSession({ headers: req.headers });
  if (!session) return new Response('Sign in as an owner first.', { status: 401 });
  const url = new URL(req.url);
  const today = manilaDay(new Date());
  const from = url.searchParams.get('from') || `${today.slice(0, 7)}-01`;
  const to = url.searchParams.get('to') || today;
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || !day.test(to) || to < from) return new Response('Pick a valid date range.', { status: 400 });
  const report = (url.searchParams.get('report') ?? 'ledger') as ReportName;
  const sheets = await exportSheets(getDb(), report, { from, to }, Object.fromEntries(url.searchParams));
  if (!sheets) return new Response('Unknown report.', { status: 404 });
  return xlsxResponse(`wuy-${report}-${from}-to-${to}`, sheets);
}
