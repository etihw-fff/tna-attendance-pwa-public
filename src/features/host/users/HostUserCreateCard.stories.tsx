import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostUserCreateCard } from './HostUserCreateCard';
import { HostUserCreateSheetContent } from './HostUserManagementSection';
import { userManagementModel } from '../../../storybook/fixtures';
import { hostUserCreateFormSchema } from './hostUserForms';
const meta = {
  title: 'Host/HostUserCreateCard',
  component: CreateDemo,
  args: { mode: 'interactive' },
  argTypes: {
    mode: {
      control: 'select',
      options: [
        'interactive',
        'limit',
        'pending',
        'loading',
        'fetch-error',
        'error',
      ],
    },
  },
  render: (args) => <CreateDemo key={args.mode} {...args} />,
} satisfies Meta<typeof CreateDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function CreateDemo({ mode }: { mode: string }) {
  const [loadRecovered, setLoadRecovered] = useState(false);
  const isFetchError = mode === 'fetch-error' && !loadRecovered;
  const [fields, setFields] = useState({
    displayName: mode === 'pending' ? '山田 太郎' : '',
    loginName: mode === 'pending' ? 'yamada' : '',
    pin: mode === 'pending' ? '1234' : '',
    showCreatePin: false,
  });
  const [message, setMessage] = useState(
    mode === 'error' ? '名前とPINを確認してください' : '',
  );
  const [created, setCreated] = useState(false);
  const updateField = (
    field: 'displayName' | 'loginName' | 'pin',
    value: string,
  ) => {
    setFields((previous) => ({ ...previous, [field]: value }));
    setMessage('');
    setCreated(false);
  };
  const props = {
    ...fields,
    isUserRequestPending: mode === 'pending',
    isUserLimitReached: mode === 'limit',
    error: message,
    userRequestTargetId: mode === 'pending' ? 'create' : null,
    userRequestLabel: '追加中',
    validateCreateForVerification: () => {
      const result = hostUserCreateFormSchema.safeParse(fields);
      if (!result.success) {
        setMessage(
          result.error.issues[0]?.message || '入力内容を確認してください',
        );
        return false;
      }
      setMessage('');
      return true;
    },
    onDisplayNameChange: (v: string) => updateField('displayName', v),
    onLoginNameChange: (v: string) => updateField('loginName', v),
    onPinChange: (v: string) => updateField('pin', v),
    onToggleCreatePin: () =>
      setFields((s) => ({ ...s, showCreatePin: !s.showCreatePin })),
    onCreateUser: () => {
      setFields({
        displayName: '',
        loginName: '',
        pin: '',
        showCreatePin: false,
      });
      setMessage('');
      setCreated(true);
    },
  };
  const model = {
    ...userManagementModel,
    ...props,
    managedUsersLoaded: mode !== 'loading' && !isFetchError,
    managedUsersError: isFetchError ? 'ユーザー情報を取得できません' : '',
    onRetryManagedUsers: () => setLoadRecovered(true),
  };
  return (
    <div className="max-w-[430px]">
      {mode === 'loading' || mode === 'fetch-error' ? (
        <HostUserCreateSheetContent model={model} />
      ) : (
        <HostUserCreateCard {...props} />
      )}
      {created ? (
        <p role="status" className="mt-3 text-xs text-white/60">
          Storybookデモ：user追加操作を確認しました。実データは作成していません。
        </p>
      ) : null}
    </div>
  );
}
export const Interactive: Story = {};
export const LimitReached: Story = { args: { mode: 'limit' } };
export const SheetError: Story = { args: { mode: 'fetch-error' } };
