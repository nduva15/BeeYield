/**
 * Pure TypeScript dashboard export & input-sanitization utilities.
 *
 * Security & correctness guarantees:
 * - Numeric inputs are finite-checked and clamped cleanly (never NaN/Infinity).
 * - CSV cells are neutralized against spreadsheet formula injection (=, +, -, @, \t, \r).
 * - Downloads use Blob + <a download> with clean URL revocation (never window.open without noopener).
 */

const FORMULA_INJECTION_PREFIX_RE = /^[=+\-@\t\r]/;

export function sanitizeFiniteNumber(
  val: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const low = Number.isFinite(min) ? min : -Number.MAX_SAFE_INTEGER;
  const high = Number.isFinite(max) ? max : Number.MAX_SAFE_INTEGER;
  const [lo, hi] = low <= high ? [low, high] : [high, low];
  const safeFallback = Number.isFinite(fallback)
    ? Math.min(hi, Math.max(lo, fallback))
    : lo;

  if (val === null || val === undefined || typeof val === 'boolean') {
    return safeFallback;
  }
  if (typeof val === 'string' && val.trim() === '') {
    return safeFallback;
  }

  const parsed = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(parsed)) {
    return safeFallback;
  }
  return Math.min(hi, Math.max(lo, parsed));
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  let text: string;
  if (typeof value === 'string') {
    text = value;
  } else if (typeof value === 'number' || typeof value === 'boolean') {
    text = String(value);
  } else {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  }

  const trimmedStart = text.trimStart();
  if (
    FORMULA_INJECTION_PREFIX_RE.test(text) ||
    FORMULA_INJECTION_PREFIX_RE.test(trimmedStart)
  ) {
    text = `'${text}`;
  }

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildCsvContent(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const headerLine = headers.map((header) => escapeCsvCell(header)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return [headerLine, ...dataLines].join('\n');
}

function sanitizeDownloadFilename(filename: string, defaultExt: string): string {
  const withoutControls = Array.from(String(filename || 'beeyield-export'))
    .map((ch) => (ch.charCodeAt(0) < 32 ? '-' : ch))
    .join('');
  const cleaned = withoutControls
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/^\.+/, '')
    .trim();
  const base = cleaned || 'beeyield-export';
  return base.toLowerCase().endsWith(defaultExt) ? base : `${base}${defaultExt}`;
}

function triggerBlobDownload(filename: string, blob: Blob): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}

export function exportJsonFile(filename: string, data: unknown): void {
  const safeName = sanitizeDownloadFilename(filename, '.json');
  const jsonText = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(safeName, blob);
}

export function exportCsvFile(
  filename: string,
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): void {
  const safeName = sanitizeDownloadFilename(filename, '.csv');
  const csvText = buildCsvContent(headers, rows);
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(safeName, blob);
}
