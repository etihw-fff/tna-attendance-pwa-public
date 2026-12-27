import type { FormEvent } from 'react';
import type { FieldPathValue } from 'react-hook-form';
import {
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
  AdminSection,
  StatusMessage,
} from '../../../admin/AdminLayout';
import { AdminCompanySettingsFields } from '../../../admin/CompanySettingsFields';
import { AdminHostsEditor } from '../../../admin/HostSettingsFields';
import type { AdminHostEditableField } from '../../../admin/HostSettingsFields';

import { AdminCompanyStatusCard } from './AdminCompanyStatusCard';
import { flatInsetPanelClass } from '../../../components/layoutClassNames';
import { labelTone, metaTone } from '../../../constants';
import type {
  AdminCompanyEditForm as AdminCompanyEditFormValues,
  AdminHostFormRow,
} from '../../../admin/companyTypes';
import type { AdminCompanyDetail } from '../../../admin/companyContracts';
type SetField = <K extends Exclude<keyof AdminCompanyEditFormValues, 'hosts'>>(
  field: K,
  value: FieldPathValue<AdminCompanyEditFormValues, K>,
) => void;
type SetHostField = <K extends AdminHostEditableField>(
  index: number,
  field: K,
  value: AdminHostFormRow[K],
) => void;
export type AdminCompanyEditFormProps = {
  company: AdminCompanyDetail;
  form: AdminCompanyEditFormValues;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  setField: SetField;
  setHostField: SetHostField;
  addHost: () => void;
  removeHost: (index: number) => void;
  interactionLocked: boolean;
  isSuspended: boolean;
  statusReason: string;
  isStatusChanging: boolean;
  setStatusReason: (value: string) => void;
  openStatusVerification: () => void;
  error: string;
  message: string;
  verificationAction: '' | 'save' | 'status' | 'delete';
  isSubmitting: boolean;
};
export function AdminCompanyEditForm({
  company,
  form,
  handleSubmit,
  setField,
  setHostField,
  addHost,
  removeHost,
  interactionLocked,
  isSuspended,
  statusReason,
  isStatusChanging,
  setStatusReason,
  openStatusVerification,
  error,
  message,
  verificationAction,
  isSubmitting,
}: AdminCompanyEditFormProps) {
  return (
    <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
      <AdminSection>
        <AdminCard className="grid gap-4">
          <AdminField label="会社名">
            <AdminInput
              value={form.name}
              onChange={(event) => setField('name', event.target.value)}
              required
              disabled={interactionLocked}
            />
          </AdminField>
          <div className={flatInsetPanelClass}>
            <p className={labelTone}>状態</p>
            <p
              className={`mt-2 text-[0.9375rem] leading-none font-bold tracking-[0.04em] ${isSuspended ? 'tna-text-warning' : 'text-white'}`}
            >
              {company.status}
            </p>
            <p className={`mt-2 ${metaTone}`}>
              {isSuspended
                ? `停止理由: ${company.suspendedReason || '-'}`
                : '通常利用できます'}
            </p>
          </div>
          <AdminCompanySettingsFields
            planCode={form.planCode}
            closingDayEnabled={form.closingDayEnabled}
            timeRoundingEnabled={form.timeRoundingEnabled}
            overtimeFeatureEnabled={form.overtimeFeatureEnabled}
            onChange={setField}
            disabled={interactionLocked}
          />
        </AdminCard>
      </AdminSection>

      <AdminSection>
        <AdminCompanyStatusCard
          isSuspended={isSuspended}
          statusReason={statusReason}
          isMutating={interactionLocked}
          isStatusChanging={isStatusChanging}
          onStatusReasonChange={setStatusReason}
          onOpenVerification={openStatusVerification}
        />
      </AdminSection>

      <AdminSection>
        <AdminCard className="grid gap-4">
          <AdminHostsEditor
            hosts={form.hosts}
            onHostChange={setHostField}
            onHostAdd={addHost}
            onHostRemove={removeHost}
            disabled={interactionLocked}
          />
        </AdminCard>
      </AdminSection>

      <AdminSection>
        <StatusMessage error={error} message={message} />
        <AdminButton
          type="submit"
          className="w-full whitespace-nowrap"
          disabled={interactionLocked && verificationAction !== 'save'}
          loading={isSubmitting || verificationAction === 'save'}
          loadingLabel={isSubmitting ? '保存中' : null}
        >
          保存
        </AdminButton>
      </AdminSection>
    </form>
  );
}
