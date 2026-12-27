import type { CompanyAdminDetail } from '../admin/companyReadModels';

export type InternalCompanySummary = {
  companyId: string;
  companyGenerationId: string;
  companyName: string;
  appStatus: CompanyAdminDetail['status'];
  planCode: CompanyAdminDetail['planCode'];
  userLimit: number | null;
  closingDayEnabled: boolean;
  closingDay: number | null;
  timeRoundingEnabled: boolean;
  timeRoundingMinutes: number;
  overtimeEnabled: boolean;
  overtimeStartTime: string;
};

export type InternalCompanyResponse = {
  ok: true;
  status: 'succeeded';
  company: InternalCompanySummary;
};

export type InternalRecoveryResult =
  | { status: 'succeeded'; response: InternalCompanyResponse }
  | { status: 'retry' | 'unknown'; response?: never };
