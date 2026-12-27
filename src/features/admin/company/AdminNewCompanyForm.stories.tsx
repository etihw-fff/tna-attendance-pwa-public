import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import type { FieldPathValue } from 'react-hook-form';
import type {
  AdminHostFormRow,
  AdminNewCompanyForm as AdminNewCompanyFormValues,
} from '../../../admin/companyTypes';
import {
  createInitialAdminNewCompanyForm,
  adminNewCompanyFormSchema,
  appendAdminHostFormRow,
  removeAdminHostFormRow,
  updateAdminHostFormRow,
} from '../forms/adminCompanyForms';
import { AdminNewCompanyForm } from './AdminNewCompanyForm';
import { AdminSensitiveActionPanel } from '../../../admin/AdminLayout';
import { longName } from '../../../storybook/fixtures';
const meta = {
  title: 'Admin/AdminNewCompanyForm',
  component: Demo,
  args: { mode: 'default' },
  render: (args) => <Demo key={args.mode} {...args} />,
  argTypes: {
    mode: {
      control: 'select',
      options: ['default', 'filled', 'hosts', 'error', 'verify', 'saving'],
    },
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
function Demo({ mode }: { mode: string }) {
  const [form, setForm] = useState<AdminNewCompanyFormValues>(() => {
    const base = createInitialAdminNewCompanyForm();
    if (
      mode === 'filled' ||
      mode === 'hosts' ||
      mode === 'verify' ||
      mode === 'saving'
    )
      return {
        ...base,
        companyId: 'demo',
        name: mode === 'hosts' ? longName : 'サンプル株式会社',
        hosts: [
          {
            ...base.hosts[0],
            displayName: '管理担当',
            loginName: 'host01',
            pin: '1234',
          },
          ...(mode === 'hosts'
            ? [
                {
                  ...base.hosts[0],
                  rowKey: 'new:2',
                  displayName: '副担当',
                  loginName: 'host02',
                  pin: '5678',
                },
              ]
            : []),
        ],
      };
    return base;
  });
  const [open, setOpen] = useState(mode === 'verify' || mode === 'saving');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(
    mode === 'error' ? '会社IDと初期Hostを確認してください' : '',
  );
  const setField = <
    K extends Exclude<keyof AdminNewCompanyFormValues, 'hosts'>,
  >(
    field: K,
    value: FieldPathValue<AdminNewCompanyFormValues, K>,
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
      <AdminNewCompanyForm
        form={form}
        handleSubmit={(event) => {
          event.preventDefault();
          const result = adminNewCompanyFormSchema.safeParse(form);
          if (!result.success) {
            setError(
              result.error.issues[0]?.message || '入力内容を確認してください',
            );
            return;
          }
          setError('');
          setNotice('');
          setOpen(true);
        }}
        setField={setField}
        setHostField={setHostField}
        addHost={() =>
          setForm((v) => ({ ...v, hosts: appendAdminHostFormRow(v.hosts) }))
        }
        removeHost={(i) =>
          setForm((v) => ({ ...v, hosts: removeAdminHostFormRow(v.hosts, i) }))
        }
        formLocked={open || mode === 'saving'}
        error={error}
        isSubmitting={mode === 'saving'}
        verificationOpen={open}
      />
      <AdminSensitiveActionPanel
        open={open}
        title="会社と初期Hostを作成"
        description="この作成1回だけ本人確認します"
        confirmLabel="本人確認して会社を作成"
        onConfirm={async () => {
          setOpen(false);
          setError('');
          setNotice(
            'Storybookデモ：作成内容を確認しました（実データは作成しません）。',
          );
        }}
        onCancel={() => setOpen(false)}
        loading={mode === 'saving'}
        loadingLabel="作成中"
      />
      {notice ? (
        <p role="status" className="text-sm text-white/70">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
export const Interactive: Story = {};
export const MultipleHostsAndLongName: Story = { args: { mode: 'hosts' } };
export const Verification: Story = { args: { mode: 'verify' } };
