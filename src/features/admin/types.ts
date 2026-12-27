import type { AdminCompanyDetail } from '../../admin/companyTypes';
import type {
  AdminSecurityEvent,
  AdminSecuritySession,
} from '../../admin/securityContracts';
import type { AdminSensitiveVerificationValues } from '../../admin/adminSensitiveVerification';
import type {
  AdminMaintenanceDetail,
  AdminMaintenanceStateEntry,
} from './queries/adminOperationsQuery';

export type AdminCompanyStatusAction = 'reactivate' | 'suspend';

export type AdminCompanyStatusCardProps = {
  isSuspended: boolean;
  statusReason: string;
  isMutating: boolean;
  isStatusChanging: boolean;
  onStatusReasonChange: (value: string) => void;
  onOpenVerification: () => void;
};

export type AdminCompanyDeleteCardProps = {
  company: Pick<AdminCompanyDetail, 'id'>;
  confirmCompanyId: string;
  isMutating: boolean;
  canDelete: boolean;
  isDeleting: boolean;
  verificationOpen: boolean;
  onConfirmCompanyIdChange: (value: string) => void;
  onOpenVerification: () => void;
  onCloseVerification: () => void;
  onConfirmDelete: (
    values: AdminSensitiveVerificationValues,
  ) => void | Promise<void>;
};

export type AdminMaintenanceCardProps = {
  lastRun?: AdminMaintenanceStateEntry;
  lastFullSuccess?: AdminMaintenanceStateEntry;
  lastRunDetail?: AdminMaintenanceDetail | null;
  lastRunStatus: string;
  busy: boolean;
  reloading: boolean;
  verificationOpen: boolean;
  onReload: () => void;
  onOpenVerification: () => void;
  onCloseVerification: () => void;
  onRunMaintenance: (
    values: AdminSensitiveVerificationValues,
  ) => void | Promise<void>;
};

export type AdminSessionItem = AdminSecuritySession;

export type AdminSessionAction =
  { type: 'revoke'; sessionId: string } | { type: 'logoutOthers' };

export type AdminSecurityEventItem = AdminSecurityEvent;

export type AdminRecoveryVerifyAction = '' | 'recovery' | 'reset';
