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

import type {
  AdminNewCompanyForm as AdminNewCompanyFormValues,
  AdminHostFormRow,
} from '../../../admin/companyTypes';
type SetField = <K extends Exclude<keyof AdminNewCompanyFormValues, 'hosts'>>(
  field: K,
  value: FieldPathValue<AdminNewCompanyFormValues, K>,
) => void;
type SetHostField = <K extends AdminHostEditableField>(
  index: number,
  field: K,
  value: AdminHostFormRow[K],
) => void;
export type AdminNewCompanyFormProps = {
  form: AdminNewCompanyFormValues;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  setField: SetField;
  setHostField: SetHostField;
  addHost: () => void;
  removeHost: (index: number) => void;
  formLocked: boolean;
  error: string;
  isSubmitting: boolean;
  verificationOpen: boolean;
};
export function AdminNewCompanyForm({
  form,
  handleSubmit,
  setField,
  setHostField,
  addHost,
  removeHost,
  formLocked,
  error,
  isSubmitting,
  verificationOpen,
}: AdminNewCompanyFormProps) {
  return (
    <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
      <AdminSection>
        <AdminCard className="grid gap-4">
          <AdminField label="会社ID">
            <AdminInput
              value={form.companyId}
              onChange={(event) => setField('companyId', event.target.value)}
              placeholder="example-company"
              required
              disabled={formLocked}
            />
          </AdminField>
          <AdminField label="会社名">
            <AdminInput
              value={form.name}
              onChange={(event) => setField('name', event.target.value)}
              placeholder="Example Inc."
              required
              disabled={formLocked}
            />
          </AdminField>
        </AdminCard>
      </AdminSection>

      <AdminSection>
        <AdminCard className="grid gap-4">
          <AdminHostsEditor
            hosts={form.hosts}
            onHostChange={setHostField}
            onHostAdd={addHost}
            onHostRemove={removeHost}
            disabled={formLocked}
          />
        </AdminCard>
      </AdminSection>

      <AdminSection>
        <AdminCard className="grid gap-4">
          <AdminCompanySettingsFields
            planCode={form.planCode}
            closingDayEnabled={form.closingDayEnabled}
            timeRoundingEnabled={form.timeRoundingEnabled}
            overtimeFeatureEnabled={form.overtimeFeatureEnabled}
            onChange={setField}
            disabled={formLocked}
          />
        </AdminCard>
      </AdminSection>

      <AdminSection>
        <StatusMessage error={error} />
        <AdminButton
          type="submit"
          className="w-full whitespace-nowrap"
          loading={isSubmitting || verificationOpen}
          loadingLabel={isSubmitting ? '作成中' : null}
        >
          会社を作成
        </AdminButton>
      </AdminSection>
    </form>
  );
}
