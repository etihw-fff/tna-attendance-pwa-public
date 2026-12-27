import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import type { FieldPathValue } from 'react-hook-form';
import type {
  AdminHostFormRow,
  AdminCompanyEditForm as AdminCompanyEditFormValues,
} from '../../../admin/companyTypes';
import {
  mapAdminCompanyToEditForm,
  adminCompanyEditFormSchema,
  appendAdminHostFormRow,
  removeAdminHostFormRow,
  updateAdminHostFormRow,
} from '../forms/adminCompanyForms';
import { AdminCompanyEditForm } from './AdminCompanyEditForm';
import { AdminSensitiveActionPanel } from '../../../admin/AdminLayout';
import { adminCompany } from '../../../storybook/fixtures';
const meta = {
  title: 'Admin/AdminCompanyEditForm',
  component: Demo,
  args: { mode: 'default' },
  render: (args) => <Demo key={args.mode} {...args} />,
  argTypes: {
    mode: {
      control: 'select',
      options: [
        'default',
        'suspended',
        'hosts',
        'deactivate-host',
        'inactive-host',
        'verify',
        'saving',
        'error',
      ],
    },
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
function Demo({ mode }: { mode: string }) {
  const [isSuspended, setIsSuspended] = useState(mode === 'suspended');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const company = {
    ...adminCompany,
    hosts:
      mode === 'inactive-host'
        ? adminCompany.hosts.map((host) => ({ ...host, isActive: false }))
        : adminCompany.hosts,
    status: isSuspended ? ('inactive' as const) : ('active' as const),
    suspendedReason: isSuspended ? reason || '管理上の利用停止' : null,
  };
  const [form, setForm] = useState<AdminCompanyEditFormValues>(() => {
    const values = mapAdminCompanyToEditForm(company);
    if (mode === 'hosts')
      return { ...values, hosts: appendAdminHostFormRow(values.hosts) };
    if (mode === 'deactivate-host')
      return {
        ...values,
        hosts: values.hosts.map((host, index) =>
          index === 0 ? { ...host, deactivate: true } : host,
        ),
      };
    return values;
  });
  const [verification, setVerification] = useState<
    '' | 'save' | 'status' | 'delete'
  >(mode === 'verify' || mode === 'saving' ? 'save' : '');
  const [error, setError] = useState(
    mode === 'error' ? '更新に失敗しました' : '',
  );
  const setField = <
    K extends Exclude<keyof AdminCompanyEditFormValues, 'hosts'>,
  >(
    field: K,
    value: FieldPathValue<AdminCompanyEditFormValues, K>,
  ) => setForm((v) => ({ ...v, [field]: value }));
  const setHostField = <K extends keyof AdminHostFormRow>(
    index: number,
    field: K,
    value: AdminHostFormRow[K],
  ) =>
    setForm((v) => ({
      ...v,
      hosts: updateAdminHostFormRow(v.hosts, index, field, value),
    }));
  return (
    <div className="max-w-[430px] space-y-4">
      <AdminCompanyEditForm
        company={company}
        form={form}
        handleSubmit={(event) => {
          event.preventDefault();
          const result = adminCompanyEditFormSchema.safeParse(form);
          if (!result.success) {
            setError(
              result.error.issues[0]?.message || '入力内容を確認してください',
            );
            return;
          }
          setError('');
          setNotice('');
          setVerification('save');
        }}
        setField={setField}
        setHostField={setHostField}
        addHost={() =>
          setForm((v) => ({ ...v, hosts: appendAdminHostFormRow(v.hosts) }))
        }
        removeHost={(index) =>
          setForm((v) => ({
            ...v,
            hosts: removeAdminHostFormRow(v.hosts, index),
          }))
        }
        interactionLocked={mode === 'saving' || Boolean(verification)}
        isSuspended={company.status === 'inactive'}
        statusReason={reason}
        isStatusChanging={false}
        setStatusReason={setReason}
        openStatusVerification={() => setVerification('status')}
        error={error}
        message={notice}
        verificationAction={verification}
        isSubmitting={mode === 'saving'}
      />
      <AdminSensitiveActionPanel
        open={Boolean(verification)}
        title="本人確認"
        description="この操作のためだけに本人確認します"
        onConfirm={async () => {
          const action = verification;
          setVerification('');
          setError('');
          if (action === 'status') {
            setIsSuspended((current) => !current);
            setNotice(
              'Storybookデモ：会社状態を切り替えました（実データは変更しません）。',
            );
          } else {
            setNotice(
              'Storybookデモ：保存内容を確認しました（実データは変更しません）。',
            );
          }
        }}
        onCancel={() => setVerification('')}
        loading={mode === 'saving'}
        loadingLabel="保存中"
      />
    </div>
  );
}
export const Interactive: Story = {};
export const HostChanges: Story = { args: { mode: 'hosts' } };
export const Verification: Story = { args: { mode: 'verify' } };
