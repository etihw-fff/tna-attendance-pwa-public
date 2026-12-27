export const BREAK_INPUT_MODES = ['manual', 'select', 'both'] as const;
export const MAX_BREAK_MINUTES = 480;

export type BreakInputMode = (typeof BREAK_INPUT_MODES)[number];

export type BreakSettingsLike = {
  breakInputMode: BreakInputMode;
  breakPresetMinutes: readonly number[];
};

type BreakPresetOptions = {
  includeZero?: boolean;
};

export const isBreakInputMode = (value: string): value is BreakInputMode =>
  BREAK_INPUT_MODES.some((mode) => mode === value);

const readStrictBreakMinute = (value: unknown): number | null => {
  if (typeof value === 'number')
    return Number.isInteger(value) && value >= 0 && value <= MAX_BREAK_MINUTES
      ? value
      : null;
  if (typeof value !== 'string' || !/^[0-9]+$/u.test(value.trim())) return null;
  const minutes = Number(value.trim());
  return Number.isInteger(minutes) &&
    minutes >= 0 &&
    minutes <= MAX_BREAK_MINUTES
    ? minutes
    : null;
};

export const parseBreakPresetMinutesInput = (
  value: unknown,
  { includeZero = true }: BreakPresetOptions = {},
): number[] | null => {
  const rawItems: unknown[] = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value
          .split(/[、,\s]+/u)
          .map((item) => item.trim())
          .filter(Boolean)
      : [];
  if (!rawItems.length) return null;

  const parsed: number[] = [];
  for (const item of rawItems) {
    const minutes = readStrictBreakMinute(item);
    if (minutes === null) return null;
    parsed.push(minutes);
  }
  const unique = [...new Set(parsed)];
  if (includeZero && !unique.includes(0)) unique.push(0);
  return unique.sort((left, right) => left - right);
};

export const shouldAllowManualBreakInput = (mode: BreakInputMode): boolean =>
  mode === 'manual' || mode === 'both';

export const shouldAllowPresetBreakInput = (mode: BreakInputMode): boolean =>
  mode === 'select' || mode === 'both';

export const validateBreakMinutesForSettings = (
  breakMinutes: unknown,
  settings: BreakSettingsLike,
): string => {
  const minutes = readStrictBreakMinute(breakMinutes);
  if (minutes === null) {
    return `休憩時間は0〜${MAX_BREAK_MINUTES}分で入力してください`;
  }

  if (settings.breakInputMode !== 'select') return '';
  if (!settings.breakPresetMinutes.includes(minutes)) {
    return '休憩時間は会社で設定された選択肢から選んでください';
  }
  return '';
};
