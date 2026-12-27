import { ApiError } from './http';
import { validateBreakMinutesForSettings } from '../utils/breakSettings';
import type { BreakSettingsLike } from '../utils/breakSettings';

export const assertBreakMinutesAllowed = (
  breakMinutes: unknown,
  company: BreakSettingsLike,
): void => {
  const error = validateBreakMinutesForSettings(breakMinutes, company);
  if (error) throw new ApiError(400, error, 'invalid_break_minutes');
};
