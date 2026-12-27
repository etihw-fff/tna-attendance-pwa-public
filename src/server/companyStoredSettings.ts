import { isClosingDay } from '../utils/period';
import { isTimeRoundingMinutes } from '../utils/timeRounding';
import { parseBreakPresetMinutesInput } from '../utils/breakSettings';
import {
  COMPANY_PLAN_CODES,
  type CompanyPlanCode,
} from '../utils/companyPlans';
import {
  readNullableDbInteger,
  readRequiredDbEnum,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';

export const readStoredCompanyPlanCode = (value: unknown): CompanyPlanCode =>
  readRequiredDbEnum(value, 'companies.plan_code', COMPANY_PLAN_CODES);

export const readStoredBreakPresetMinutes = (value: unknown): number[] => {
  const text = readRequiredDbNonEmptyString(
    value,
    'companies.break_preset_minutes',
  );
  const parsed = parseBreakPresetMinutesInput(text);
  if (!parsed)
    throw new Error(
      'Database row invariant violation: companies.break_preset_minutes must contain valid preset minutes',
    );
  return parsed;
};

export const readStoredClosingDay = (value: unknown): number | null => {
  const day = readNullableDbInteger(value, 'companies.closing_day');
  if (day !== null && !isClosingDay(day))
    throw new Error(
      'Database row invariant violation: companies.closing_day must be null or 1..30',
    );
  return day;
};

export const readStoredTimeRoundingMinutes = (value: unknown): number => {
  const minutes = readRequiredDbInteger(
    value,
    'companies.time_rounding_minutes',
  );
  if (!isTimeRoundingMinutes(minutes))
    throw new Error(
      'Database row invariant violation: companies.time_rounding_minutes must be 1..60',
    );
  return minutes;
};
