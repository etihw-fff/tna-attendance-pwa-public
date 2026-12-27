import { z } from 'zod';
import { requestJson } from './core';
import {
  attendanceRecordSchema,
  companyPolicySchema,
  monthlyLockSchema,
  periodSchema,
} from './schemas';
import type {
  ApiObject,
  NormalizedAttendanceRecord,
  NormalizedCompanyPolicy,
  NormalizedMonthlyLock,
} from './types';
import { EXPORT_LOG_TYPES } from '../../utils/runtimeContracts';

const nonEmptyStringSchema = z.string().min(1);
const okSchema = z.literal(true);

type FetchRecordsInput = {
  companyId: string;
  period?: string;
  userId?: string;
};

type SaveRecordInput = {
  companyId: string;
  userId: string;
  date: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: number;
  expectedUpdatedAt: number | null;
};

export type FetchedRecordsState = {
  records: NormalizedAttendanceRecord[];
  locks: NormalizedMonthlyLock[];
};

const recordsResponseSchema = z
  .object({
    ok: okSchema,
    company: companyPolicySchema,
    locks: z.array(monthlyLockSchema),
    records: z.array(attendanceRecordSchema),
    period: periodSchema.nullable(),
  })
  .strict();
const recordMutationResponseSchema = z
  .object({
    ok: okSchema,
    record: attendanceRecordSchema,
  })
  .strict();
const recordDeleteResponseSchema = z
  .object({
    ok: okSchema,
    deleted: z.literal(true),
    recordId: nonEmptyStringSchema,
  })
  .strict();
const exportLogResponseSchema = z
  .object({
    ok: okSchema,
    exportLog: z
      .object({
        id: nonEmptyStringSchema,
        companyId: nonEmptyStringSchema,
        period: periodSchema,
        exportType: z.enum(EXPORT_LOG_TYPES),
        targetUserId: nonEmptyStringSchema.nullable(),
        createdAt: z.number(),
      })
      .strict(),
  })
  .strict();

type RecordsResponse = z.infer<typeof recordsResponseSchema>;
type RecordMutationResponse = z.infer<typeof recordMutationResponseSchema>;
type RecordDeleteResponse = z.infer<typeof recordDeleteResponseSchema>;
type ExportLogResponse = z.infer<typeof exportLogResponseSchema>;

const isRecordsResponse = (
  payload: ApiObject,
): payload is ApiObject & RecordsResponse =>
  recordsResponseSchema.safeParse(payload).success;

const isRecordMutationResponse = (
  payload: ApiObject,
): payload is ApiObject & RecordMutationResponse =>
  recordMutationResponseSchema.safeParse(payload).success;

const isRecordDeleteResponse = (
  payload: ApiObject,
): payload is ApiObject & RecordDeleteResponse =>
  recordDeleteResponseSchema.safeParse(payload).success;

const isExportLogResponse = (
  payload: ApiObject,
): payload is ApiObject & ExportLogResponse =>
  exportLogResponseSchema.safeParse(payload).success;

const syncFetchedCompanyPolicy = (company: NormalizedCompanyPolicy): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('tna-company-policy-sync', {
      detail: { company },
    }),
  );
};

export const fetchRecords = async ({
  companyId,
  period,
  userId,
}: FetchRecordsInput): Promise<FetchedRecordsState> => {
  const params = new URLSearchParams({ companyId });
  if (period) params.set('period', period);
  if (userId) params.set('userId', userId);
  const payload = await requestJson(
    `/api/records?${params.toString()}`,
    {},
    isRecordsResponse,
  );
  syncFetchedCompanyPolicy(payload.company);
  return {
    records: payload.records,
    locks: payload.locks,
  };
};

export const saveRecord = async ({
  companyId,
  userId,
  date,
  clockIn,
  clockOut,
  breakMinutes,
  expectedUpdatedAt,
}: SaveRecordInput): Promise<NormalizedAttendanceRecord> => {
  const payload = await requestJson(
    '/api/records',
    {
      method: 'POST',
      body: {
        companyId,
        userId,
        date,
        clockIn,
        clockOut,
        breakMinutes,
        expectedUpdatedAt,
      },
    },
    isRecordMutationResponse,
  );
  return payload.record;
};

export const deleteRecordById = ({
  companyId,
  recordId,
  expectedUpdatedAt,
}: {
  companyId: string;
  recordId: string;
  expectedUpdatedAt: number;
}): Promise<RecordDeleteResponse> => {
  const params = new URLSearchParams({
    companyId,
    expectedUpdatedAt: String(expectedUpdatedAt),
  });
  return requestJson(
    `/api/records/${encodeURIComponent(recordId)}?${params.toString()}`,
    { method: 'DELETE' },
    isRecordDeleteResponse,
  );
};

export const logExport = ({
  companyId,
  period,
  exportType,
  targetUserId,
}: {
  companyId: string;
  period: string;
  exportType: 'records' | 'summary';
  targetUserId?: string;
}): Promise<ExportLogResponse> =>
  requestJson(
    '/api/export-logs',
    {
      method: 'POST',
      body: {
        companyId,
        period,
        exportType,
        ...(targetUserId ? { targetUserId } : {}),
      },
      keepalive: true,
    },
    isExportLogResponse,
  );
