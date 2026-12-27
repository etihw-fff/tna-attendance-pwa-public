import type { CompanyPlanCode } from '../../utils/companyPlans';
import type { CompanyDatabaseCleanupResult } from './companyDatabaseCleanup';
import type { CompanyAdminDetailWithGeneration } from './companyReadModels';

type CompanyStatus = CompanyAdminDetailWithGeneration['status'];
type CompanyInternalApiLog =
  CompanyAdminDetailWithGeneration['internalApiLogs'][number];

type AdminCompanyListTransport = {
  id: string;
  name: string;
  status: CompanyStatus;
  activeUserCount: number;
  userLimit: number | null;
  planCode: CompanyPlanCode;
  closingDayEnabled: boolean;
  timeRoundingEnabled: boolean;
  overtimeFeatureEnabled: boolean;
  dbName: string | null;
  provisionedBy: string;
  suspendedReason: string | null;
};

type AdminCompanyDetailTransport = Omit<AdminCompanyListTransport, 'dbName'> & {
  generationId: string;
  suspendedAt: number | null;
  updatedAt: number;
  createdAt: number;
  hosts: Array<{
    id: string;
    displayName: string;
    loginName: string;
    isActive: boolean;
  }>;
  internalApiLogs: Array<
    Pick<
      CompanyInternalApiLog,
      | 'requestId'
      | 'action'
      | 'status'
      | 'updatedAt'
      | 'errorCode'
      | 'errorMessage'
    >
  >;
};

type AdminDeletedCompanyDatabaseTransport = {
  dbName: string;
  claimed: boolean;
  pending: boolean;
} | null;

export const serializeAdminCompanyListItem = (
  company: AdminCompanyListTransport,
): AdminCompanyListTransport => ({
  id: company.id,
  name: company.name,
  status: company.status,
  activeUserCount: company.activeUserCount,
  userLimit: company.userLimit,
  planCode: company.planCode,
  closingDayEnabled: company.closingDayEnabled,
  timeRoundingEnabled: company.timeRoundingEnabled,
  overtimeFeatureEnabled: company.overtimeFeatureEnabled,
  dbName: company.dbName,
  provisionedBy: company.provisionedBy,
  suspendedReason: company.suspendedReason,
});

export const serializeAdminCompanyDetail = (
  company: CompanyAdminDetailWithGeneration,
): AdminCompanyDetailTransport => ({
  id: company.id,
  name: company.name,
  status: company.status,
  activeUserCount: company.activeUserCount,
  userLimit: company.userLimit,
  planCode: company.planCode,
  closingDayEnabled: company.closingDayEnabled,
  timeRoundingEnabled: company.timeRoundingEnabled,
  overtimeFeatureEnabled: company.overtimeFeatureEnabled,
  provisionedBy: company.provisionedBy,
  suspendedReason: company.suspendedReason,
  generationId: company.generationId,
  suspendedAt: company.suspendedAt,
  updatedAt: company.updatedAt,
  createdAt: company.createdAt,
  hosts: company.hosts.map((host) => ({
    id: host.id,
    displayName: host.displayName,
    loginName: host.loginName,
    isActive: host.isActive,
  })),
  internalApiLogs: company.internalApiLogs.map((log) => ({
    requestId: log.requestId,
    action: log.action,
    status: log.status,
    updatedAt: log.updatedAt,
    errorCode: log.errorCode,
    errorMessage: log.errorMessage,
  })),
});

export const serializeDeletedCompanyDatabase = (
  result: CompanyDatabaseCleanupResult | null,
): AdminDeletedCompanyDatabaseTransport =>
  result
    ? {
        dbName: result.dbName,
        claimed: result.claimed,
        pending: result.pending,
      }
    : null;
