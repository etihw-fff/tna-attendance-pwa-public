import { ApiError } from '../http';
import type { DbClient } from '../db/types';
import { readStoredBreakPresetMinutes } from '../companyStoredSettings';
import type { AuthSessionSnapshot } from '../security/auth';
import { runHostSettingsCompanyUpdate } from './settingsRoute';
import {
  isBreakInputMode,
  parseBreakPresetMinutesInput,
  shouldAllowPresetBreakInput,
} from '../../utils/breakSettings';
import type { BreakInputMode } from '../../utils/breakSettings';

const validateBreakInputMode = (value: unknown): BreakInputMode => {
  const mode = String(value || '').trim();
  if (!isBreakInputMode(mode)) {
    throw new ApiError(
      400,
      '休憩入力方法を正しく選択してください',
      'invalid_break_input_mode',
    );
  }
  return mode;
};

const validateBreakPresetInput = (value: unknown): number[] => {
  const parsed = parseBreakPresetMinutesInput(value);
  if (!parsed) {
    throw new ApiError(
      400,
      '休憩時間の選択肢は0〜480分の整数で入力してください',
      'invalid_break_preset_minutes',
    );
  }
  return parsed;
};

export const updateHostBreakSettings = async (
  db: DbClient,
  companyId: string,
  session: AuthSessionSnapshot,
  input: { breakInputMode: unknown; breakPresetMinutes?: unknown },
): Promise<{
  breakInputMode: BreakInputMode;
  breakPresetMinutes: number[];
}> => {
  const breakInputMode = validateBreakInputMode(input.breakInputMode);
  const now = Date.now();
  let breakPresetMinutes: number[] = [];
  await runHostSettingsCompanyUpdate(db, companyId, session, async (tx) => {
    const fresh = await tx.execute({
      sql: 'SELECT break_preset_minutes FROM companies WHERE id = ? LIMIT 1',
      args: [companyId],
    });
    const row = fresh.rows[0];
    if (!row) {
      throw new ApiError(404, '会社が見つかりません', 'company_not_found');
    }
    const currentPreset = readStoredBreakPresetMinutes(
      row.break_preset_minutes,
    );
    breakPresetMinutes = shouldAllowPresetBreakInput(breakInputMode)
      ? input.breakPresetMinutes === undefined
        ? currentPreset
        : validateBreakPresetInput(input.breakPresetMinutes)
      : currentPreset;
    return tx.execute({
      sql: `UPDATE companies
            SET break_input_mode = ?, break_preset_minutes = ?, updated_at = ?
            WHERE id = ?`,
      args: [breakInputMode, breakPresetMinutes.join(','), now, companyId],
    });
  });
  return { breakInputMode, breakPresetMinutes };
};
