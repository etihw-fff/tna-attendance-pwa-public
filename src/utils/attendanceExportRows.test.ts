import {
  buildSummaryExportRows,
  buildUserRecordExportRows,
} from './attendanceExportRows';

describe('attendance export rows', () => {
  test('adds a stable user identity and status to the monthly summary', () => {
    expect(
      buildSummaryExportRows([
        {
          user: { id: 'user_old', displayName: '山田 太郎', isActive: false },
          days: 20,
          hours: '160:00',
          regularHours: '150:00',
          overtimeHours: '10:00',
          incompleteCount: 1,
        },
        {
          user: { id: 'user_new', displayName: '山田 太郎', isActive: true },
          days: 10,
          hours: '80:00',
          regularHours: '80:00',
          overtimeHours: '0:00',
          incompleteCount: 0,
        },
      ]),
    ).toEqual([
      ['user名', '出勤日数', '総労働時間', '未完了件数', '識別ID', '利用状態'],
      ['山田 太郎', 20, '160:00', 1, 'user_old', '停止済み'],
      ['山田 太郎', 10, '80:00', 0, 'user_new', '利用中'],
    ]);
  });

  test('includes regular/overtime columns and identity when requested', () => {
    expect(
      buildSummaryExportRows(
        [
          {
            user: { id: 'user_1', displayName: '山田 太郎', isActive: true },
            days: 20,
            hours: '160:00',
            regularHours: '150:00',
            overtimeHours: '10:00',
            incompleteCount: 0,
          },
        ],
        { showOvertimeColumns: true },
      ),
    ).toEqual([
      [
        'user名',
        '出勤日数',
        '総労働時間',
        '通常労働時間',
        '残業時間',
        '未完了件数',
        '識別ID',
        '利用状態',
      ],
      ['山田 太郎', 20, '160:00', '150:00', '10:00', 0, 'user_1', '利用中'],
    ]);
  });

  test('marks an incomplete record while preserving its former user identity', () => {
    expect(
      buildUserRecordExportRows(
        { id: 'user_retired', displayName: '山田 太郎', isActive: false },
        [
          {
            date: '2026-01-15',
            clockIn: '09:00',
            clockOut: '',
            breakMinutes: 60,
          },
        ],
      ),
    ).toEqual([
      [
        'user名',
        '日付',
        '出勤',
        '退勤',
        '休憩分',
        '労働時間',
        '状態',
        '識別ID',
        '利用状態',
      ],
      [
        '山田 太郎',
        '2026-01-15',
        '09:00',
        '未入力',
        60,
        '未確定',
        '未完了',
        'user_retired',
        '停止済み',
      ],
    ]);
  });

  test('includes identity and status in overtime-enabled user records', () => {
    expect(
      buildUserRecordExportRows(
        { id: 'user_active', displayName: '山田 太郎', isActive: true },
        [
          {
            date: '2026-01-15',
            clockIn: '09:00',
            clockOut: '18:00',
            breakMinutes: 60,
            overtimeWorkMinutes: 0,
          },
        ],
        {
          overtimePolicies: [
            {
              effectiveFrom: '2026-01-01',
              overtimeEnabled: true,
              overtimeStartTime: '18:00',
            },
          ],
        },
      )[0],
    ).toEqual([
      'user名',
      '日付',
      '出勤',
      '退勤',
      '休憩分',
      '総労働時間',
      '通常労働時間',
      '残業時間',
      '残業ルール',
      '状態',
      '識別ID',
      '利用状態',
    ]);
  });
});
