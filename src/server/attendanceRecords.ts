import { getEnsuredCompanyDb } from './db/company';
import {
  readNullableDbString,
  readRequiredDbInteger,
  readRequiredDbNonEmptyString,
} from './db/rowValues';
import { ApiError } from './http';
import { assertCompanyUserExists } from './companyUsers';
import {
  assertActiveUserInCompany,
  calcWorkMinuteBreakdown,
  serializeAttendanceRecord,
  validateRecordPayload,
} from './attendance';
import { readCompanyPolicy, serializeCompanyPolicy } from './companyPolicy';
import { assertBreakMinutesAllowed } from './breakSettings';
import { createId } from './id';
import { assertDateUnlocked, readMonthlyLocks } from './monthlyLocks';
import { resolveOvertimePolicyForDateFromPolicies } from './overtimePolicies';
import { assertSessionSnapshotCurrent } from './security/sessionSnapshot';
import { runCompanyDbWriteTransaction } from './companyDbTransaction';
import { withCompanyWriteLease } from './companyWriteLease';
import { getPeriodRangeWithLocks } from '../utils/period';
import { roundRecordTimesDown } from '../utils/timeRounding';
import type { DbClient, DbExecutor } from './db/types';
import type { SessionSnapshot } from './security/sessionSnapshot';
import type {
  AttendanceRecordInput,
  SerializedAttendanceRecord,
} from './attendance';
import type { MonthlyLock, MonthlyPeriodRange } from './monthlyLocks';
import type { SerializedCompanyPolicy } from './companyPolicy';

const ATTENDANCE_LEASE_RELEASE_OPTIONS = {
  releaseFailureDetails: { source: 'src/server/attendanceRecords.ts' },
};

const RECORD_WRITE_CONFLICT_MESSAGE =
  '記録が更新されています。再読み込みしてからやり直してください';

const serializeAttendanceEditSnapshot = (
  row: Record<string, unknown>,
): string =>
  JSON.stringify({
    id: readRequiredDbNonEmptyString(row.id, 'attendance_records.id'),
    user_id: readRequiredDbNonEmptyString(
      row.user_id,
      'attendance_records.user_id',
    ),
    date: readRequiredDbNonEmptyString(row.date, 'attendance_records.date'),
    clock_in: readRequiredDbNonEmptyString(
      row.clock_in,
      'attendance_records.clock_in',
    ),
    clock_out: readNullableDbString(
      row.clock_out,
      'attendance_records.clock_out',
    ),
    break_minutes: readRequiredDbInteger(
      row.break_minutes,
      'attendance_records.break_minutes',
    ),
    overtime_work_minutes: readRequiredDbInteger(
      row.overtime_work_minutes,
      'attendance_records.overtime_work_minutes',
    ),
    created_at: readRequiredDbInteger(
      row.created_at,
      'attendance_records.created_at',
    ),
    updated_at: readRequiredDbInteger(
      row.updated_at,
      'attendance_records.updated_at',
    ),
  });

export const readAttendanceRecords = async (
  managementDb: DbExecutor,
  {
    companyId,
    period = '',
    requestedUserId = '',
    session,
  }: {
    companyId: string;
    period?: string;
    requestedUserId?: string;
    session: SessionSnapshot;
  },
): Promise<{
  records: SerializedAttendanceRecord[];
  locks: MonthlyLock[];
  period: string | null;
  company: SerializedCompanyPolicy;
}> => {
  const company = await readCompanyPolicy(managementDb, companyId);
  const userId =
    session.actor_type === 'user' ? session.actor_id : requestedUserId;

  if (
    session.actor_type === 'user' &&
    requestedUserId &&
    requestedUserId !== session.actor_id
  )
    throw new ApiError(
      403,
      '自分以外の記録は取得できません',
      'record_user_forbidden',
    );

  if (userId) {
    if (session.actor_type === 'user')
      await assertActiveUserInCompany(managementDb, { companyId, userId });
    else await assertCompanyUserExists(managementDb, { companyId, userId });
  }

  const db = await getEnsuredCompanyDb(companyId, {
    expectedCompanyGenerationId: session.company_generation_id,
  });
  const locks = await readMonthlyLocks(db, { companyId });
  const conditions: string[] = [];
  const args: string[] = [];
  let periodRange: MonthlyPeriodRange | null = null;

  if (period) {
    const calculatedRange = getPeriodRangeWithLocks(
      period,
      company.closingDay,
      locks,
    );
    periodRange = {
      companyId,
      period: calculatedRange.period,
      start: calculatedRange.start,
      endInclusive: calculatedRange.endInclusive,
      endExclusive: calculatedRange.endExclusive,
    };
    conditions.push('date >= ? AND date < ?');
    args.push(periodRange.start, periodRange.endExclusive);
  }
  if (userId) {
    conditions.push('user_id = ?');
    args.push(userId);
  }

  const result = await db.execute({
    sql: `SELECT id, user_id, date, clock_in, clock_out, break_minutes, overtime_work_minutes, created_at, updated_at
          FROM attendance_records
          WHERE ${conditions.length ? conditions.join(' AND ') : '1 = 1'}
          ORDER BY date ASC, user_id ASC`,
    args,
  });

  await assertSessionSnapshotCurrent(managementDb, session);
  return {
    records: result.rows.map((row) =>
      serializeAttendanceRecord(row, companyId),
    ),
    locks,
    period: period || null,
    company: serializeCompanyPolicy(company),
  };
};

export const upsertAttendanceRecord = async (
  managementDb: DbClient,
  {
    record,
    expectedUpdatedAt,
    session,
  }: {
    record: AttendanceRecordInput;
    expectedUpdatedAt: number | null;
    session: SessionSnapshot;
  },
): Promise<{ created: boolean; record: SerializedAttendanceRecord }> => {
  const expectedCompanyGenerationId = session.company_generation_id;
  return withCompanyWriteLease(
    managementDb,
    {
      companyId: record.companyId,
      actorType: 'user',
      actorId: session.actor_id,
      sessionId: session.id,
      purpose: 'attendance.upsert',
    },
    async () => {
      const company = await readCompanyPolicy(managementDb, record.companyId);
      const rawError = validateRecordPayload(record);
      if (rawError) throw new ApiError(400, rawError, 'invalid_record');

      const roundedRecord = roundRecordTimesDown(
        record,
        company.timeRoundingMinutes,
      );
      const validationError = validateRecordPayload(roundedRecord);
      if (validationError)
        throw new ApiError(400, validationError, 'invalid_record');
      assertBreakMinutesAllowed(roundedRecord.breakMinutes, company);

      if (roundedRecord.userId !== session.actor_id)
        throw new ApiError(
          403,
          '自分以外の記録は保存できません',
          'record_user_forbidden',
        );

      const db = await getEnsuredCompanyDb(roundedRecord.companyId, {
        expectedCompanyGenerationId,
      });
      const now = Date.now();
      const calculationPolicy = resolveOvertimePolicyForDateFromPolicies(
        company.overtimePolicies,
        { date: roundedRecord.date },
      );
      const breakdown = calcWorkMinuteBreakdown(
        roundedRecord,
        calculationPolicy,
      );
      let existed = false;
      let previousCreatedAt = now;
      let savedUpdatedAt = now;
      let id = '';

      await runCompanyDbWriteTransaction(
        db,
        roundedRecord.companyId,
        async (tx) => {
          await assertDateUnlocked(tx, { date: roundedRecord.date });
          const existing = await tx.execute({
            sql: 'SELECT * FROM attendance_records WHERE user_id = ? AND date = ? LIMIT 1',
            args: [roundedRecord.userId, roundedRecord.date],
          });
          const before = existing.rows[0] || null;
          existed = before !== null;
          const storedUpdatedAt = before
            ? readRequiredDbInteger(
                before.updated_at,
                'attendance_records.updated_at',
              )
            : null;
          if (storedUpdatedAt !== expectedUpdatedAt) {
            throw new ApiError(
              409,
              RECORD_WRITE_CONFLICT_MESSAGE,
              'record_write_conflict',
            );
          }

          if (before) {
            const currentUpdatedAt = readRequiredDbInteger(
              before.updated_at,
              'attendance_records.updated_at',
            );
            savedUpdatedAt = Math.max(now, currentUpdatedAt + 1);
            id = readRequiredDbNonEmptyString(
              before.id,
              'attendance_records.id',
            );
            previousCreatedAt = readRequiredDbInteger(
              before.created_at,
              'attendance_records.created_at',
            );
            const updated = await tx.execute({
              sql: `UPDATE attendance_records
                    SET clock_in = ?, clock_out = ?, break_minutes = ?, overtime_work_minutes = ?, updated_at = MAX(?, updated_at + 1)
                    WHERE id = ? AND updated_at = ?`,
              args: [
                roundedRecord.clockIn,
                roundedRecord.clockOut || null,
                roundedRecord.breakMinutes,
                breakdown.overtimeWorkMinutes,
                now,
                id,
                expectedUpdatedAt,
              ],
            });
            if (updated.rowsAffected !== 1) {
              throw new ApiError(
                409,
                RECORD_WRITE_CONFLICT_MESSAGE,
                'record_write_conflict',
              );
            }
          } else {
            id = createId('rec');
            await tx.execute({
              sql: `INSERT INTO attendance_records
                    (id, user_id, date, clock_in, clock_out, break_minutes, overtime_work_minutes, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              args: [
                id,
                roundedRecord.userId,
                roundedRecord.date,
                roundedRecord.clockIn,
                roundedRecord.clockOut || null,
                roundedRecord.breakMinutes,
                breakdown.overtimeWorkMinutes,
                now,
                now,
              ],
            });
          }

          const action = before ? 'update' : 'create';
          await tx.execute({
            sql: `INSERT INTO attendance_edit_logs
                  (id, record_id, user_id, action, before_json, after_json, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [
              createId('log'),
              id,
              roundedRecord.userId,
              action,
              before ? serializeAttendanceEditSnapshot(before) : null,
              serializeAttendanceEditSnapshot({
                id,
                user_id: roundedRecord.userId,
                date: roundedRecord.date,
                clock_in: roundedRecord.clockIn,
                clock_out: roundedRecord.clockOut || null,
                break_minutes: roundedRecord.breakMinutes,
                overtime_work_minutes: breakdown.overtimeWorkMinutes,
                created_at: previousCreatedAt,
                updated_at: savedUpdatedAt,
              }),
              now,
            ],
          });
        },
        { managementDb, expectedCompanyGenerationId },
      );

      const saved = {
        id,
        user_id: roundedRecord.userId,
        date: roundedRecord.date,
        clock_in: roundedRecord.clockIn,
        clock_out: roundedRecord.clockOut || null,
        break_minutes: roundedRecord.breakMinutes,
        overtime_work_minutes: breakdown.overtimeWorkMinutes,
        created_at: previousCreatedAt,
        updated_at: savedUpdatedAt,
      };

      return {
        created: !existed,
        record: serializeAttendanceRecord(saved, roundedRecord.companyId),
      };
    },
    ATTENDANCE_LEASE_RELEASE_OPTIONS,
  );
};

export const deleteAttendanceRecord = async (
  managementDb: DbClient,
  {
    companyId,
    recordId,
    expectedUpdatedAt,
    session,
  }: {
    companyId: string;
    recordId: string;
    expectedUpdatedAt: number;
    session: SessionSnapshot;
  },
): Promise<{ deleted: true; recordId: string }> => {
  const expectedCompanyGenerationId = session.company_generation_id;
  return withCompanyWriteLease(
    managementDb,
    {
      companyId,
      actorType: 'user',
      actorId: session.actor_id,
      sessionId: session.id,
      purpose: 'attendance.delete',
    },
    async () => {
      const db = await getEnsuredCompanyDb(companyId, {
        expectedCompanyGenerationId,
      });
      const now = Date.now();

      await runCompanyDbWriteTransaction(
        db,
        companyId,
        async (tx) => {
          const before = (
            await tx.execute({
              sql: 'SELECT * FROM attendance_records WHERE id = ? LIMIT 1',
              args: [recordId],
            })
          ).rows[0];
          if (!before)
            throw new ApiError(404, '記録が見つかりません', 'record_not_found');
          const storedUserId = readRequiredDbNonEmptyString(
            before.user_id,
            'attendance_records.user_id',
          );
          if (storedUserId !== session.actor_id)
            throw new ApiError(
              403,
              '自分以外の記録は操作できません',
              'record_user_forbidden',
            );
          const storedUpdatedAt = readRequiredDbInteger(
            before.updated_at,
            'attendance_records.updated_at',
          );
          if (storedUpdatedAt !== expectedUpdatedAt)
            throw new ApiError(
              409,
              RECORD_WRITE_CONFLICT_MESSAGE,
              'record_write_conflict',
            );
          const storedDate = readRequiredDbNonEmptyString(
            before.date,
            'attendance_records.date',
          );
          await assertDateUnlocked(tx, { date: storedDate });
          const deleted = await tx.execute({
            sql: 'DELETE FROM attendance_records WHERE id = ? AND updated_at = ?',
            args: [recordId, expectedUpdatedAt],
          });
          if (deleted.rowsAffected !== 1)
            throw new ApiError(
              409,
              RECORD_WRITE_CONFLICT_MESSAGE,
              'record_write_conflict',
            );
          await tx.execute({
            sql: `INSERT INTO attendance_edit_logs
                  (id, record_id, user_id, action, before_json, after_json, created_at)
                  VALUES (?, ?, ?, 'delete', ?, NULL, ?)`,
            args: [
              createId('log'),
              recordId,
              storedUserId,
              serializeAttendanceEditSnapshot(before),
              now,
            ],
          });
        },
        { managementDb, expectedCompanyGenerationId },
      );

      return { deleted: true, recordId };
    },
    ATTENDANCE_LEASE_RELEASE_OPTIONS,
  );
};
