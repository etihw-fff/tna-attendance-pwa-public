import { serializeAttendanceRecord, validateRecordPayload } from './attendance';

describe('server attendance validation', () => {
  test('rejects invalid calendar dates and future clock values', () => {
    expect(
      validateRecordPayload(
        {
          companyId: 'company-1',
          userId: 'user-1',
          date: '2026-02-31',
          clockIn: '09:00',
          clockOut: '18:00',
          breakMinutes: 60,
        },
        { today: '2026-12-31', allowFuture: true },
      ),
    ).toBe('日付を正しく入力してください');

    expect(
      validateRecordPayload(
        {
          companyId: 'company-1',
          userId: 'user-1',
          date: '2028-02-29',
          clockIn: '09:00',
          clockOut: '18:00',
          breakMinutes: 60,
        },
        { today: '2028-12-31', allowFuture: true },
      ),
    ).toBeNull();

    expect(
      validateRecordPayload(
        {
          companyId: 'company-1',
          userId: 'user-1',
          date: '2026-08-19',
          clockIn: '11:01',
          clockOut: '',
          breakMinutes: 0,
        },
        {
          today: '2026-08-19',
          nowParts: { date: '2026-08-19', minutes: 11 * 60 },
        },
      ),
    ).toBe('未来の時刻は登録できません');
  });

  test('requires valid clock ordering and break minutes', () => {
    const base = {
      companyId: 'company-1',
      userId: 'user-1',
      date: '2026-08-19',
      clockIn: '09:00',
      clockOut: '18:00',
      breakMinutes: 60,
    };

    expect(
      validateRecordPayload(
        { ...base, clockOut: '08:59' },
        { today: '2026-08-19', allowFuture: true },
      ),
    ).toBe('退勤時間は出勤時間より後にしてください');
    expect(
      validateRecordPayload(
        { ...base, breakMinutes: -1 },
        { today: '2026-08-19', allowFuture: true },
      ),
    ).toBe('休憩時間を正しく入力してください');
    expect(
      validateRecordPayload(base, {
        today: '2026-08-19',
        allowFuture: true,
      }),
    ).toBeNull();
  });

  test('serializes records at the API boundary', () => {
    expect(
      serializeAttendanceRecord(
        {
          id: 'record-1',
          user_id: 'user-1',
          date: '2026-08-19',
          clock_in: '09:00',
          clock_out: null,
          break_minutes: 0,
          overtime_work_minutes: 0,
          created_at: 10,
          updated_at: 20,
        },
        'company-1',
      ),
    ).toMatchObject({
      id: 'record-1',
      companyId: 'company-1',
      userId: 'user-1',
      clockOut: '',
      isIncomplete: true,
      createdAt: 10,
      updatedAt: 20,
    });
  });
});
