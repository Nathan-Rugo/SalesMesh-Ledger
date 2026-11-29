/**
 * @file csv.ts
 * @description RFC 4180 CSV for the read-only exports (decisions, agent statement).
 *
 * A cell that starts with = + - or @ is prefixed with a single quote so a spreadsheet never runs it as a
 * formula (CSV injection). A cell with a comma, quote, CR or LF is quoted, and its quotes are doubled.
 * Lines end in CRLF, as the RFC says.
 */

const FORMULA_START = /^[=+\-@\t\r]/;

/** One safe cell. null and undefined are empty; numbers and booleans are written as they are. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'string' ? value : String(value);
  // A number that is only negative (for example a trust delta of -0.4) is data, not a formula.
  const isPlainNumber = typeof value === 'number' && Number.isFinite(value);
  if (!isPlainNumber && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A header row plus data rows, one array of cells per row, CRLF line ends and a final line end. */
export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const line = (cells: readonly unknown[]) => cells.map(csvCell).join(',');
  return [line(header), ...rows.map(line)].join('\r\n') + '\r\n';
}
