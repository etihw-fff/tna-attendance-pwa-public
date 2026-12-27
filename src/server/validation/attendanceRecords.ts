import { z } from 'zod';

const attendanceRecordCreateStructuralSchema = z
  .object({
    companyId: z.string(),
    userId: z.string(),
    date: z.string(),
    clockIn: z.string(),
    clockOut: z.string(),
    breakMinutes: z.number(),
    expectedUpdatedAt: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const attendanceRecordCreateRequestBodySchema =
  attendanceRecordCreateStructuralSchema;
