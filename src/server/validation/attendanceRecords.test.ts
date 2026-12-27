import { attendanceRecordCreateRequestBodySchema } from './attendanceRecords';

describe('attendance record request-body schemas', () => {
  it('keeps the canonical create request contract', () => {
    expect(
      attendanceRecordCreateRequestBodySchema.parse({
        companyId: 'company-a',
        userId: 'user-a',
        date: '2026-08-16',
        clockIn: '09:00',
        clockOut: '18:00',
        breakMinutes: 60,
        expectedUpdatedAt: null,
      }),
    ).toEqual({
      companyId: 'company-a',
      userId: 'user-a',
      date: '2026-08-16',
      clockIn: '09:00',
      clockOut: '18:00',
      breakMinutes: 60,
      expectedUpdatedAt: null,
    });
  });

  it('accepts an existing-record concurrency token', () => {
    expect(
      attendanceRecordCreateRequestBodySchema.parse({
        companyId: 'company-a',
        userId: 'user-a',
        date: '2026-08-16',
        clockIn: '09:00',
        clockOut: '18:00',
        breakMinutes: 60,
        expectedUpdatedAt: 123,
      }).expectedUpdatedAt,
    ).toBe(123);
  });

  it('rejects old snake_case aliases and string break-minute coercion', () => {
    expect(
      attendanceRecordCreateRequestBodySchema.safeParse({
        companyId: 'company-a',
        userId: 'user-a',
        date: '2026-08-16',
        clock_in: '09:00',
        clock_out: '18:00',
        break_minutes: 45,
        expectedUpdatedAt: null,
      }).success,
    ).toBe(false);
    expect(
      attendanceRecordCreateRequestBodySchema.safeParse({
        companyId: 'company-a',
        userId: 'user-a',
        date: '2026-08-16',
        clockIn: '09:00',
        clockOut: '18:00',
        breakMinutes: '60',
        expectedUpdatedAt: null,
      }).success,
    ).toBe(false);
  });

  it('requires a null-or-integer concurrency token', () => {
    expect(
      attendanceRecordCreateRequestBodySchema.safeParse({
        companyId: 'company-a',
        userId: 'user-a',
        date: '2026-08-16',
        clockIn: '09:00',
        clockOut: '18:00',
        breakMinutes: 60,
      }).success,
    ).toBe(false);
    expect(
      attendanceRecordCreateRequestBodySchema.safeParse({
        companyId: 'company-a',
        userId: 'user-a',
        date: '2026-08-16',
        clockIn: '09:00',
        clockOut: '18:00',
        breakMinutes: 60,
        expectedUpdatedAt: '123',
      }).success,
    ).toBe(false);
  });

  it('does not move attendance business validation into the Zod boundary', () => {
    const result = attendanceRecordCreateRequestBodySchema.safeParse({
      companyId: 'company-a',
      userId: 'user-a',
      date: 'not-a-date',
      clockIn: '99:99',
      clockOut: '',
      breakMinutes: 60,
      expectedUpdatedAt: null,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.date).toBe('not-a-date');
    expect(result.data.clockIn).toBe('99:99');
    expect(result.data.breakMinutes).toBe(60);
  });
});
