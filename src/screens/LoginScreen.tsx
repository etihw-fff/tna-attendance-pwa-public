import { useSyncExternalStore } from 'react';
import type { SessionPayload } from '../client/api/types';
import { loginWithPin } from '../utils/apiClient';
import { loginWithPasskey } from '../client/api/passkey';
import { usePasskeyAvailability } from '../features/auth/usePasskeyAvailability';
import {
  hasLocalPasskey,
  subscribeLocalPasskeys,
} from '../features/auth/localPasskeys';
import { AppShell } from '../components/AppShell';
import { LoginPanel } from '../features/auth/LoginPanel';
import type { LoginFormValues } from '../features/auth/loginForm';

const LAST_LOGIN_NAME_KEY = 'tna-last-login-name-v1';

const readLastLoginName = (): string => {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LAST_LOGIN_NAME_KEY) || '';
  } catch {
    return '';
  }
};

const subscribeLastLoginName = (onStoreChange: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => undefined;
  const handleStorage = (event: StorageEvent) => {
    if (event.key === LAST_LOGIN_NAME_KEY) onStoreChange();
  };
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
};

const readServerLastLoginName = (): string => '';

const saveLastLoginName = (loginName: string): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_LOGIN_NAME_KEY, loginName);
  } catch {
    // localStorageが使えない環境では保存せず続行
  }
};

export type LoginScreenProps = {
  onLogin: (session: SessionPayload) => void;
  animationKey?: string;
  initialError?: string;
};

export function LoginScreen({
  onLogin,
  animationKey = 'login',
  initialError = '',
}: LoginScreenProps) {
  const passkeyAvailable = usePasskeyAvailability();
  const passkeyRegistered = useSyncExternalStore(
    subscribeLocalPasskeys,
    hasLocalPasskey,
    () => false,
  );
  const initialLoginName = useSyncExternalStore(
    subscribeLastLoginName,
    readLastLoginName,
    readServerLastLoginName,
  );

  const submit = async ({ loginName, pin }: LoginFormValues) => {
    const result = await loginWithPin({ loginName, pin });
    saveLastLoginName(loginName);
    onLogin(result.session);
  };

  const submitPasskey = async () => {
    const result = await loginWithPasskey();
    onLogin(result.session);
  };

  return (
    <AppShell>
      <LoginPanel
        animationKey={animationKey}
        initialLoginName={initialLoginName}
        initialError={initialError}
        onSubmit={submit}
        onPasskeyLogin={
          passkeyAvailable && passkeyRegistered ? submitPasskey : undefined
        }
      />
    </AppShell>
  );
}
