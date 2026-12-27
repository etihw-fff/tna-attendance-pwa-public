import { z } from 'zod';
import { requestJson } from './core';
import { monthlyLockSchema } from './schemas';
import type { ApiObject, MonthlyLockState } from './types';

type MonthlyLockInput = {
  companyId: string;
  period: string;
};

const monthlyLockResponseSchema = z
  .object({
    ok: z.literal(true),
    lock: monthlyLockSchema.nullable(),
  })
  .strict();

type MonthlyLockResponse = z.infer<typeof monthlyLockResponseSchema>;

const isMonthlyLockResponse = (
  payload: ApiObject,
): payload is ApiObject & MonthlyLockResponse =>
  monthlyLockResponseSchema.safeParse(payload).success;

export const lockMonthlyPeriod = async ({
  companyId,
  period,
}: MonthlyLockInput): Promise<MonthlyLockState> => {
  const payload = await requestJson(
    '/api/monthly-locks',
    {
      method: 'POST',
      body: { companyId, period },
    },
    isMonthlyLockResponse,
  );
  return { lock: payload.lock };
};

export const unlockMonthlyPeriod = async ({
  companyId,
  period,
}: MonthlyLockInput): Promise<MonthlyLockState> => {
  const params = new URLSearchParams({ companyId, period });
  const payload = await requestJson(
    `/api/monthly-locks?${params.toString()}`,
    { method: 'DELETE' },
    isMonthlyLockResponse,
  );
  return { lock: payload.lock };
};
