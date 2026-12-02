import 'server-only';
import ExcelJS from 'exceljs';

export type Column = { header: string; key: string; width?: number; money?: boolean };
export type Sheet = { name: string; columns: Column[]; rows: Record<string, unknown>[] };

/** An .xlsx download. Money columns are written as pesos (centavos ÷ 100) with a peso number format. */
export async function xlsxResponse(filename: string, sheets: Sheet[]) {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31));
    ws.columns = s.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? (c.money ? 14 : 18) }));
    for (const r of s.rows) ws.addRow(Object.fromEntries(s.columns.map((c) => [c.key, c.money && typeof r[c.key] === 'number' ? (r[c.key] as number) / 100 : r[c.key]])));
    s.columns.forEach((c, i) => {
      if (c.money) ws.getColumn(i + 1).numFmt = '"₱"#,##0.00;[Red]-"₱"#,##0.00';
    });
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}.xlsx"`,
    },
  });
}
