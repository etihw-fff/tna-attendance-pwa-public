import { useState } from 'react';
import { logExport } from '../../../utils/apiClient';
import { downloadCSV } from '../../../utils/csv';
import {
  buildSummaryExportRows,
  buildUserRecordExportRows,
} from '../../../utils/attendanceExportRows';
import type {
  NormalizedAttendanceRecord,
  NormalizedOvertimePolicy,
  NormalizedUser,
} from '../../../client/api/types';
import type { OvertimeSettingsLike } from '../../../utils/overtimeSettings';
import type { HostMonthlySummaryItem } from './types';

const sanitizeFilenamePart = (value: string, fallback = 'user') => {
  const normalized = value
    .normalize('NFKC')
    .trim()
    .replace(/[\\/:*?"<>|#%&{}$!'@+`=]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || fallback;
};

type UseHostExportInput = {
  companyId: string;
  month: string;
  summary: HostMonthlySummaryItem[];
  showMonthOvertimeColumns: boolean;
  overtimePolicies: NormalizedOvertimePolicy[];
  overtimePolicyFallback: OvertimeSettingsLike;
  renderedUserRecordId: string | null;
  renderedUserRecordUser: NormalizedUser | null;
  renderedUserMonthRecords: NormalizedAttendanceRecord[];
  monthRecordsByUserId: Map<string, NormalizedAttendanceRecord[]>;
};

export function useHostExport({
  companyId,
  month,
  summary,
  showMonthOvertimeColumns,
  overtimePolicies,
  overtimePolicyFallback,
  renderedUserRecordId,
  renderedUserRecordUser,
  renderedUserMonthRecords,
  monthRecordsByUserId,
}: UseHostExportInput) {
  const [exportError, setExportError] = useState('');
  const [exportWarning, setExportWarning] = useState('');

  function clearExportMessages() {
    setExportError('');
    setExportWarning('');
  }

  async function logCsvExport(
    exportType: 'records' | 'summary',
    targetUserId?: string,
  ) {
    try {
      await logExport({
        companyId,
        period: month,
        exportType,
        targetUserId,
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'host_export_log_failed',
          exportType,
          targetUserId: targetUserId || null,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      setExportWarning('CSVは出力しましたが、出力履歴を記録できませんでした。');
    }
  }

  function buildSummaryRows() {
    return buildSummaryExportRows(summary, {
      showOvertimeColumns: showMonthOvertimeColumns,
    });
  }

  function buildUserRecordRows(
    user: NormalizedUser,
    userRecords: NormalizedAttendanceRecord[],
  ) {
    return buildUserRecordExportRows(user, userRecords, {
      overtimePolicies,
      overtimePolicyFallback,
    });
  }

  async function exportSummary() {
    clearExportMessages();
    try {
      const result = await downloadCSV(
        `attendance-summary-${month}.csv`,
        buildSummaryRows(),
        { preferShare: 'mobile' },
      );
      if (result !== 'cancelled') await logCsvExport('summary');
    } catch {
      setExportError('CSVを出力できませんでした。もう一度お試しください。');
    }
  }

  async function exportUserRecords(
    user: NormalizedUser | null = renderedUserRecordUser,
  ) {
    if (!user) return;
    clearExportMessages();
    const userRecords =
      user.id === renderedUserRecordId
        ? renderedUserMonthRecords
        : monthRecordsByUserId.get(user.id) || [];
    const filenameUser = sanitizeFilenamePart(user.loginName);
    const filenameId = sanitizeFilenamePart(user.id);
    try {
      const result = await downloadCSV(
        `attendance-records-${month}-${filenameUser}-${filenameId}.csv`,
        buildUserRecordRows(user, userRecords),
        { preferShare: 'mobile' },
      );
      if (result !== 'cancelled') await logCsvExport('records', user.id);
    } catch {
      setExportError('CSVを出力できませんでした。もう一度お試しください。');
    }
  }

  return {
    exportError,
    exportWarning,
    clearExportMessages,
    exportSummary,
    exportUserRecords,
  };
}
