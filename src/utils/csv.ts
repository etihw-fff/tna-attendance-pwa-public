const FORMULA_PREFIX_PATTERN = /^[\t\r\n ]*[=+\-@]/u;

type CsvCellValue = unknown;
type CsvRow = ReadonlyArray<CsvCellValue>;
export type CsvData = ReadonlyArray<CsvRow>;
type CsvSharePreference = boolean | 'mobile';
export type CsvDownloadResult = 'shared' | 'cancelled' | 'downloaded';

type ShareCsvResult = 'shared' | 'cancelled' | false;

type DownloadCsvOptions = {
  preferShare?: CsvSharePreference;
};

const csvEscape = (value: unknown): string => {
  const raw = String(value ?? '');
  const safe = FORMULA_PREFIX_PATTERN.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};

const buildCSV = (rows: CsvData): string =>
  rows.map((row) => row.map(csvEscape).join(',')).join('\n');

const CSV_MIME_TYPE = 'text/csv;charset=utf-8;';
const CSV_FILE_MIME_TYPE = 'text/csv';

const isMobileShareTarget = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const userAgent = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1;
};

const tryShareCSV = async (
  filename: string,
  blob: Blob,
): Promise<ShareCsvResult> => {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }

  const file = new File([blob], filename, { type: CSV_FILE_MIME_TYPE });
  const shareData: ShareData = { files: [file], title: filename };
  if (
    typeof navigator.canShare === 'function' &&
    !navigator.canShare(shareData)
  ) {
    return false;
  }

  try {
    await navigator.share(shareData);
    return 'shared';
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === 'AbortError'
    ) {
      return 'cancelled';
    }
    return false;
  }
};

export const downloadCSV = async (
  filename: string,
  rows: CsvData,
  { preferShare = 'mobile' }: DownloadCsvOptions = {},
): Promise<CsvDownloadResult> => {
  const csv = buildCSV(rows);
  const blob = new Blob(['\ufeff' + csv], { type: CSV_MIME_TYPE });
  const shouldShare =
    preferShare === true || (preferShare === 'mobile' && isMobileShareTarget());
  if (shouldShare) {
    const shareResult = await tryShareCSV(filename, blob);
    if (shareResult) return shareResult;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
};
