import { z } from 'zod';

export const userAttendanceFormSchema = z.object({
  date: z.string(),
  clockIn: z.string(),
  clockOut: z.string(),
  breakMinutes: z.string(),
});

export type UserAttendanceFormValues = z.infer<typeof userAttendanceFormSchema>;
