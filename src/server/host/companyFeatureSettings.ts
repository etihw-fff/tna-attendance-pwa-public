import { ApiError } from '../http';
import { readRequiredDbBoolean } from '../db/rowValues';
import type { DbClient } from '../db/types';
import type { AuthSessionSnapshot } from '../security/auth';
import { runHostSettingsCompanyUpdate } from './settingsRoute';

const assertCompanyFeatureEnabled = async (
  db: { execute: DbClient['execute'] },
  {
    companyId,
    column,
    field,
    message,
    code,
  }: {
    companyId: string;
    column: 'closing_day_enabled' | 'time_rounding_enabled';
    field: 'companies.closing_day_enabled' | 'companies.time_rounding_enabled';
    message: string;
    code: string;
  },
): Promise<void> => {
  const row = (
    await db.execute({
      sql: `SELECT ${column} AS enabled FROM companies WHERE id = ? LIMIT 1`,
      args: [companyId],
    })
  ).rows[0];
  if (!row) {
    throw new ApiError(404, '会社が見つかりません', 'company_not_found');
  }
  if (!readRequiredDbBoolean(row.enabled, field)) {
    throw new ApiError(403, message, code);
  }
};

export const updateHostClosingDay = async (
  db: DbClient,
  companyId: string,
  session: AuthSessionSnapshot,
  closingDay: number | null,
): Promise<void> => {
  const now = Date.now();
  await runHostSettingsCompanyUpdate(db, companyId, session, async (tx) => {
    await assertCompanyFeatureEnabled(tx, {
      companyId,
      column: 'closing_day_enabled',
      field: 'companies.closing_day_enabled',
      message: 'この会社では締め日設定が許可されていません',
      code: 'closing_day_not_enabled',
    });
    await tx.execute({
      sql: 'UPDATE companies SET closing_day = ?, updated_at = ? WHERE id = ?',
      args: [closingDay, now, companyId],
    });
  });
};

export const updateHostTimeRoundingMinutes = async (
  db: DbClient,
  companyId: string,
  session: AuthSessionSnapshot,
  timeRoundingMinutes: number,
): Promise<void> => {
  const now = Date.now();
  await runHostSettingsCompanyUpdate(db, companyId, session, async (tx) => {
    await assertCompanyFeatureEnabled(tx, {
      companyId,
      column: 'time_rounding_enabled',
      field: 'companies.time_rounding_enabled',
      message: 'この会社では勤怠記録の単位変更が許可されていません',
      code: 'time_rounding_not_enabled',
    });
    await tx.execute({
      sql: 'UPDATE companies SET time_rounding_minutes = ?, updated_at = ? WHERE id = ?',
      args: [timeRoundingMinutes, now, companyId],
    });
  });
};
