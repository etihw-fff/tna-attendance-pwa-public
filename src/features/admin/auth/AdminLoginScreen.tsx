'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import { adminLogin, goAdmin, setAdminNavigator } from '../../../admin/client';
import { AdminPwaHead } from '../../../admin/AdminPwaHead';
import { GlobalDocumentStyle } from '../../../components/GlobalDocumentStyle';
import { AppShell } from '../../../components/AppShell';
import { NetworkBusyIndicator } from '../../../components/NetworkBusyIndicator';
import { loginMainClass } from '../../../components/layoutClassNames';
import { adminLoginFormSchema } from './adminLoginForm';
import type { AdminLoginFormValues } from './adminLoginForm';
import { AdminLoginForm } from './AdminLoginFormView';
import type { AdminLoginState } from './AdminLoginFormView';
import { useCopyFeedback } from '../useCopyFeedback';

export function AdminLoginScreen() {
  const router = useRouter();
  const [state, setState] = useState<AdminLoginState>({ mode: 'password' });
  const { copyMessage, copyFailed, copyValue, resetCopyFeedback } =
    useCopyFeedback();
  const {
    control,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginFormValues>({
    resolver: zodResolver(adminLoginFormSchema),
    defaultValues: {
      password: '',
      mfaCode: '',
      recoveryCode: '',
    },
  });

  useEffect(() => setAdminNavigator(router), [router]);

  const submit = handleSubmit(async ({ password, mfaCode, recoveryCode }) => {
    clearErrors(['mfaCode', 'recoveryCode']);
    clearErrors('root.server');
    resetCopyFeedback();

    if (
      (state.mode === 'setup' || state.mode === 'totp') &&
      mfaCode.length !== 6
    ) {
      setError('mfaCode', {
        type: 'validate',
        message: 'Authenticatorの6桁コードを入力してください',
      });
      return;
    }
    if (state.mode === 'recovery' && recoveryCode.length === 0) {
      setError('recoveryCode', {
        type: 'validate',
        message: 'Recovery Codeを入力してください',
      });
      return;
    }

    try {
      const payload = await adminLogin({ password, mfaCode, recoveryCode });
      if ('mfaSetupRequired' in payload) {
        setState({ mode: 'setup', setupSecret: payload.setupSecret });
        return;
      }
      if ('mfaRequired' in payload) {
        setState({ mode: 'totp' });
        return;
      }

      reset();
      if (payload.recoveryCodes) {
        setState({ mode: 'codes', recoveryCodes: payload.recoveryCodes });
        return;
      }
      goAdmin('/admin', { replace: true });
    } catch (error) {
      setError('root.server', {
        type: 'server',
        message:
          error instanceof Error ? error.message : 'ログインに失敗しました',
      });
    }
  });

  const changeMode = (next: 'totp' | 'recovery') => {
    setState({ mode: next });
    setValue('mfaCode', '');
    setValue('recoveryCode', '');
    clearErrors(['mfaCode', 'recoveryCode']);
    clearErrors('root.server');
    resetCopyFeedback();
  };
  const error =
    errors.password?.message ||
    errors.mfaCode?.message ||
    errors.recoveryCode?.message ||
    errors.root?.server?.message ||
    '';

  return (
    <>
      <AdminPwaHead title="TNA - admin login" />
      <GlobalDocumentStyle />
      <NetworkBusyIndicator />
      <AppShell>
        <main className={loginMainClass}>
          <AdminLoginForm
            state={state}
            control={control}
            isSubmitting={isSubmitting}
            error={error}
            copyMessage={copyMessage}
            copyFailed={copyFailed}
            submit={submit}
            changeMode={changeMode}
            copyValue={copyValue}
            onContinue={() => goAdmin('/admin', { replace: true })}
          />
        </main>
      </AppShell>
    </>
  );
}
