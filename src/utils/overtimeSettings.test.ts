import {
  calculateWorkMinuteBreakdown,
  formatOvertimeRuleLabelForDate,
  normalizeOvertimeEnabled,
  normalizeOvertimeStartTime,
  shouldShowHistoricalOvertimeForRecords,
  shouldShowOvertimeForRecord,
  validateOvertimeStartTime,
} from './overtimeSettings';

describe('overtime settings utilities', () => {
  const policies = [
    {
      effectiveFrom: '2026-08-01',
      overtimeEnabled: true,
      overtimeStartTime: '21:00',
    },
    {
      effectiveFrom: '2026-08-03',
      overtimeEnabled: false,
      overtimeStartTime: '21:00',
    },
  ];

  test('normalizes supported overtime settings and rejects invalid values', () => {
    expect(normalizeOvertimeEnabled(true)).toBe(true);
    expect(normalizeOvertimeEnabled(1)).toBe(true);
    expect(normalizeOvertimeEnabled(false)).toBe(false);
    expect(normalizeOvertimeEnabled(0)).toBe(false);
    expect(() => normalizeOvertimeEnabled('enabled')).toThrow(TypeError);
    expect(normalizeOvertimeStartTime(undefined)).toBe('22:00');
    expect(normalizeOvertimeStartTime(' 21:30 ')).toBe('21:30');
    expect(() => normalizeOvertimeStartTime('invalid')).toThrow(RangeError);
    expect(validateOvertimeStartTime('21:30')).toBe('');
    expect(validateOvertimeStartTime('invalid')).toBe(
      '残業開始時刻を正しく入力してください',
    );
  });

  test('resolves historical visibility from the rule that applied on each record date', () => {
    const fallback = {
      overtimeEnabled: true,
      overtimeStartTime: '22:00',
    };

    expect(
      shouldShowOvertimeForRecord(
        { date: '2026-08-02', overtimeWorkMinutes: 0 },
        policies,
        { overtimeEnabled: false, overtimeStartTime: '22:00' },
      ),
    ).toBe(true);
    expect(
      shouldShowOvertimeForRecord(
        { date: '2026-08-04', overtimeWorkMinutes: 0 },
        policies,
        { overtimeEnabled: false, overtimeStartTime: '22:00' },
      ),
    ).toBe(false);
    expect(
      shouldShowOvertimeForRecord(
        { date: '2026-08-04', overtimeWorkMinutes: 15 },
        policies,
        { overtimeEnabled: false, overtimeStartTime: '22:00' },
      ),
    ).toBe(true);
    expect(
      shouldShowHistoricalOvertimeForRecords(
        [{ date: '2026-08-02' }, { date: '2026-08-04' }],
        policies,
        { overtimeEnabled: false, overtimeStartTime: '22:00' },
      ),
    ).toBe(true);
    expect(
      formatOvertimeRuleLabelForDate(policies, '2026-08-02', fallback),
    ).toBe('21:00以降');
    expect(
      formatOvertimeRuleLabelForDate(policies, '2026-08-04', fallback),
    ).toBe('なし');
  });

  test('suppresses overtime outwardly while the company capability is disabled', () => {
    const disabledFallback = {
      overtimeFeatureEnabled: false,
      overtimeEnabled: false,
      overtimeStartTime: '22:00',
    };

    expect(
      shouldShowOvertimeForRecord(
        { date: '2026-08-02', overtimeWorkMinutes: 30 },
        policies,
        disabledFallback,
      ),
    ).toBe(false);
    expect(
      shouldShowHistoricalOvertimeForRecords(
        [{ date: '2026-08-02', overtimeWorkMinutes: 30 }],
        policies,
        disabledFallback,
      ),
    ).toBe(false);
    expect(
      formatOvertimeRuleLabelForDate(policies, '2026-08-02', disabledFallback),
    ).toBe('なし');
  });

  test('uses the earliest stored policy for dates before policy history starts', () => {
    expect(
      shouldShowOvertimeForRecord(
        { date: '2026-07-31', overtimeWorkMinutes: 0 },
        policies,
        { overtimeEnabled: false, overtimeStartTime: '23:00' },
      ),
    ).toBe(true);
    expect(
      formatOvertimeRuleLabelForDate(policies, '2026-07-31', {
        overtimeEnabled: false,
        overtimeStartTime: '23:00',
      }),
    ).toBe('21:00以降');
  });

  test('splits regular and overtime minutes using the configured threshold', () => {
    expect(
      calculateWorkMinuteBreakdown(
        {
          clockIn: '19:00',
          clockOut: '23:00',
          breakMinutes: 0,
        },
        { overtimeEnabled: true, overtimeStartTime: '22:00' },
      ),
    ).toEqual({
      totalWorkMinutes: 240,
      regularWorkMinutes: 180,
      overtimeWorkMinutes: 60,
    });
    expect(
      calculateWorkMinuteBreakdown(
        {
          clockIn: '19:00',
          clockOut: '23:00',
          breakMinutes: 60,
        },
        { overtimeEnabled: false, overtimeStartTime: '22:00' },
      ),
    ).toEqual({
      totalWorkMinutes: 180,
      regularWorkMinutes: 180,
      overtimeWorkMinutes: 0,
    });
  });
});
