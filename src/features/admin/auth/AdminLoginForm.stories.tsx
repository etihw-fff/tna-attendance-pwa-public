import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { AdminLoginForm } from './AdminLoginFormView';
import type { AdminLoginState } from './AdminLoginFormView';
import type { AdminLoginFormValues } from './adminLoginForm';
import { ADMIN_TOTP_DIGITS } from '../../../utils/adminTotpContract';
const meta = { title: 'Auth/AdminLoginForm' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function Demo({
  mode = 'password',
  issue = '',
  loading = false,
}: {
  mode?: AdminLoginState['mode'];
  issue?: string;
  loading?: boolean;
}) {
  const [state, setState] = useState<AdminLoginState>(
    mode === 'setup'
      ? { mode: 'setup', setupSecret: 'DEMO-SETUP-SECRET-NEVER-USE' }
      : mode === 'codes'
        ? { mode: 'codes', recoveryCodes: ['DEMO-CODE-1', 'DEMO-CODE-2'] }
        : mode === 'totp'
          ? { mode: 'totp' }
          : mode === 'recovery'
            ? { mode: 'recovery' }
            : { mode: 'password' },
  );
  const [error, setError] = useState(issue);
  const [copyMessage, setCopyMessage] = useState('');
  const [notice, setNotice] = useState('');
  const { control, getValues, setValue } = useForm<AdminLoginFormValues>({
    // The production login retains the password entered before MFA.
    // Initialize direct MFA previews with that already-entered value.
    defaultValues: {
      password: mode === 'password' ? '' : 'storybook-demo-password',
      mfaCode: '',
      recoveryCode: '',
    },
  });
  return (
    <div className="max-w-[430px]">
      <AdminLoginForm
        state={state}
        control={control}
        isSubmitting={loading}
        error={error}
        copyMessage={copyMessage}
        copyFailed={false}
        submit={(event) => {
          event.preventDefault();
          const values = getValues();
          setNotice('');
          if (!values.password.trim()) {
            setError('管理者パスワードを入力してください');
            return;
          }
          if (state.mode === 'password') {
            setError('');
            setState({ mode: 'totp' });
            return;
          }
          if (state.mode === 'setup' || state.mode === 'totp') {
            if (values.mfaCode.length !== ADMIN_TOTP_DIGITS) {
              setError(
                `Authenticatorの${ADMIN_TOTP_DIGITS}桁コードを入力してください`,
              );
              return;
            }
            if (state.mode === 'setup') {
              setState({
                mode: 'codes',
                recoveryCodes: ['DEMO-CODE-1', 'DEMO-CODE-2'],
              });
              setError('');
              return;
            }
          }
          if (state.mode === 'recovery' && !values.recoveryCode.trim()) {
            setError('Recovery Codeを入力してください');
            return;
          }
          setError('');
          setNotice(
            'Storybookデモ：入力を確認しました。実際の認証は行っていません。',
          );
        }}
        changeMode={(next) => {
          setState({ mode: next });
          setValue('mfaCode', '');
          setValue('recoveryCode', '');
          setError('');
          setCopyMessage('');
          setNotice('');
        }}
        copyValue={() =>
          setCopyMessage(
            'Storybookデモ：コピー操作を確認しました。実クリップボードは変更していません。',
          )
        }
        onContinue={() => {
          setError('');
          setNotice(
            'Storybookデモ：管理画面への移動を確認しました。実際には移動しません。',
          );
        }}
      />
      {notice ? (
        <p role="status" className="mt-3 text-sm text-white/70">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
export const Password: Story = { render: () => <Demo /> };
export const MfaSetup: Story = { render: () => <Demo mode="setup" /> };
export const TotpRecovery: Story = { render: () => <Demo mode="totp" /> };
export const ServerError: Story = {
  render: () => <Demo issue="通信エラーのため認証できませんでした" />,
};
export const Submitting: Story = { render: () => <Demo loading /> };
