import {
  calcOvertimeWorkMinutes,
  calcRegularWorkMinutes,
  calcWorkMinutes,
  findLockForDate,
  getAdjacentMonth,
  getAvailableRecordMonths,
  getRecordPeriod,
  getRecordsForMonth,
  validateAttendanceRecord,
} from './attendance';

describe('attendance utilities', () => {
  test('calculates saved and derived work minutes without inventing overtime', () => {
    expect(
      calcWorkMinutes({
        date: '2026-08-19',
        clockIn: '09:00',
        clockOut: '18:00',
        breakMinutes: 60,
      }),
    ).toBe(480);
    expect(
      calcRegularWorkMinutes({
        date: '2026-08-19',
        clockIn: '20:00',
        clockOut: '23:00',
        regularWorkMinutes: 120,
      }),
    ).toBe(120);
    expect(
      calcOvertimeWorkMinutes({
        date: '2026-08-19',
        clockIn: '20:00',
        clockOut: '23:00',
        overtimeWorkMinutes: 60,
      }),
    ).toBe(60);
    expect(
      calcOvertimeWorkMinutes({
        date: '2026-08-19',
        clockIn: '20:00',
        clockOut: '23:00',
      }),
    ).toBe(0);
  });

  test('rejects future dates, future clock times, reversed times and zero work after breaks', () => {
    const today = '2026-08-19';
    expect(
      validateAttendanceRecord(
        {
          date: '2026-02-31',
          clockIn: '09:00',
          clockOut: '18:00',
          breakMinutes: 60,
        },
        today,
      ),
    ).toBe('日付を正しく入力してください');
    expect(
      validateAttendanceRecord(
        {
          date: '2026-08-20',
          clockIn: '09:00',
          clockOut: '18:00',
          breakMinutes: 60,
        },
        today,
      ),
    ).toBe('未来の日付は登録できません');
    expect(
      validateAttendanceRecord(
        {
          date: today,
          clockIn: '11:01',
          clockOut: '',
          breakMinutes: 0,
        },
        today,
        { nowParts: { date: today, minutes: 11 * 60 } },
      ),
    ).toBe('未来の時刻は登録できません');
    expect(
      validateAttendanceRecord(
        {
          date: today,
          clockIn: '18:00',
          clockOut: '09:00',
          breakMinutes: 0,
        },
        today,
        { nowParts: { date: today, minutes: 23 * 60 + 59 } },
      ),
    ).toBe('退勤時間は出勤時間より後にしてください');
    expect(
      validateAttendanceRecord(
        {
          date: today,
          clockIn: '09:00',
          clockOut: '10:00',
          breakMinutes: 60,
        },
        today,
        { nowParts: { date: today, minutes: 23 * 60 + 59 } },
      ),
    ).toBe('休憩時間が勤務時間以上になっています');
  });

  test('uses persisted lock ranges when closing-day settings later change', () => {
    const locks = {
      '2026-08': {
        period: '2026-08',
        start: '2026-07-16',
        endExclusive: '2026-08-16',
      },
    };

    expect(findLockForDate('2026-08-15', locks)?.period).toBe('2026-08');
    expect(getRecordPeriod('2026-07-16', 20, locks)).toBe('2026-08');
    expect(
      getRecordsForMonth(
        [{ date: '2026-07-16' }, { date: '2026-08-20' }],
        '2026-08',
        20,
        locks,
      ),
    ).toEqual([{ date: '2026-07-16' }]);
  });

  test('maps transition dates into the adjacent unlocked period without gaps or overlaps', () => {
    const gapLocks = {
      '2026-07': {
        period: '2026-07',
        start: '2026-06-21',
        endExclusive: '2026-07-21',
      },
    };
    expect(getRecordPeriod('2026-07-22', 25, gapLocks)).toBe('2026-08');
    expect(
      getRecordsForMonth(
        [{ date: '2026-07-20' }, { date: '2026-07-22' }],
        '2026-08',
        25,
        gapLocks,
      ),
    ).toEqual([{ date: '2026-07-22' }]);

    const overlapLocks = {
      '2026-07': {
        period: '2026-07',
        start: '2026-06-26',
        endExclusive: '2026-07-26',
      },
    };
    expect(getRecordPeriod('2026-07-22', 20, overlapLocks)).toBe('2026-07');
    expect(
      getRecordsForMonth(
        [{ date: '2026-07-22' }, { date: '2026-07-26' }],
        '2026-08',
        20,
        overlapLocks,
      ),
    ).toEqual([{ date: '2026-07-26' }]);
  });

  test('keeps month navigation deterministic', () => {
    expect(
      getAvailableRecordMonths(
        [{ date: '2026-08-19' }, { date: '2026-07-31' }],
        null,
        '2026-08',
      ),
    ).toEqual(['2026-08', '2026-07']);
    expect(getAdjacentMonth(['2026-08', '2026-07'], '2026-08', 'prev')).toBe(
      '2026-07',
    );
  });
});
