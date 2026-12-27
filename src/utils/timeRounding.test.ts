import {
  TIME_ROUNDING_MINUTE_OPTIONS,
  formatTimeRoundingLabel,
  normalizeTimeRoundingMinutes,
  roundClockTimeDown,
  roundRecordTimesDown,
} from './timeRounding';

describe('time rounding utilities', () => {
  test('supports every configured minute interval from 1 through 60', () => {
    expect(TIME_ROUNDING_MINUTE_OPTIONS).toHaveLength(60);
    expect(TIME_ROUNDING_MINUTE_OPTIONS[0]).toBe(1);
    expect(TIME_ROUNDING_MINUTE_OPTIONS[59]).toBe(60);
    expect(
      TIME_ROUNDING_MINUTE_OPTIONS.every(
        (value) => normalizeTimeRoundingMinutes(value) === value,
      ),
    ).toBe(true);
  });

  test('rejects unsupported values instead of silently defaulting', () => {
    expect(() => normalizeTimeRoundingMinutes(0)).toThrow(RangeError);
    expect(() => normalizeTimeRoundingMinutes(61)).toThrow(RangeError);
    expect(() => normalizeTimeRoundingMinutes(1.5)).toThrow(RangeError);
    expect(formatTimeRoundingLabel(15)).toBe('15分刻み');
  });

  test('rounds clock values down without changing unrelated record fields', () => {
    expect(roundClockTimeDown('10:14', 15)).toBe('10:00');
    expect(roundClockTimeDown('10:16', 15)).toBe('10:15');
    expect(
      roundRecordTimesDown(
        { id: 'r1', clockIn: '10:14', clockOut: '18:16' },
        15,
      ),
    ).toEqual({ id: 'r1', clockIn: '10:00', clockOut: '18:15' });
  });
});
