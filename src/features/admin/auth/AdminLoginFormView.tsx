import { Controller } from 'react-hook-form';
import type { Control } from 'react-hook-form';
import { ADMIN_PASSWORD_MAX_LENGTH } from '../../../admin/passwordPolicy';
import {
  Card,
  Field,
  Input,
  PrimaryButton,
  GhostButton,
} from '../../../components/ui';
import {
  plainStatusErrorClass,
  loginEyebrowClass,
  loginTitleClass,
} from '../../../components/layoutClassNames';
import { AdminLoginChallenge } from './AdminLoginChallenge';
import { AdminRecoveryCodesPanel } from './AdminRecoveryCodesPanel';
import type { AdminLoginFormValues } from './adminLoginForm';
export type AdminLoginState =
  | { mode: 'password' }
  | { mode: 'setup'; setupSecret: string }
  | { mode: 'totp' }
  | { mode: 'recovery' }
  | { mode: 'codes'; recoveryCodes: string[] };
export type AdminLoginFormProps = {
  state: AdminLoginState;
  control: Control<AdminLoginFormValues>;
  isSubmitting: boolean;
  error: string;
  copyMessage: string;
  copyFailed: boolean;
  submit: (
    event: import('react').FormEvent<HTMLFormElement>,
  ) => void | Promise<void>;
  changeMode: (mode: 'totp' | 'recovery') => void;
  copyValue: (value: string, label: string) => void | Promise<void>;
  onContinue: () => void;
};
export function AdminLoginForm({
  state,
  control,
  isSubmitting,
  error,
  copyMessage,
  copyFailed,
  submit,
  changeMode,
  copyValue,
  onContinue,
}: AdminLoginFormProps) {
  return (
    <div data-tna-login-panel>
      <div className="mb-8 select-none">
        <p className={loginEyebrowClass}>TNA ADMIN</p>
        <p className={loginTitleClass}>Admin</p>
      </div>

      <Card surface="flat" data-tna-login-card className="space-y-4">
        {state.mode === 'codes' ? (
          <AdminRecoveryCodesPanel
            codes={state.recoveryCodes}
            copyMessage={copyMessage}
            copyFailed={copyFailed}
            onCopy={() =>
              void copyValue(state.recoveryCodes.join('\n'), 'Recovery Code')
            }
            onContinue={onContinue}
          />
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              if (isSubmitting) {
                event.preventDefault();
                return;
              }
              void submit(event);
            }}
            noValidate
          >
            <Field label="管理者パスワード">
              <Controller
                name="password"
                control={control}
                render={({ field }) => (
                  <Input
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    type="password"
                    autoComplete="current-password"
                    maxLength={ADMIN_PASSWORD_MAX_LENGTH}
                  />
                )}
              />
            </Field>

            {state.mode === 'setup' ||
            state.mode === 'totp' ||
            state.mode === 'recovery' ? (
              <div className="grid gap-4">
                {state.mode === 'setup' ? (
                  <AdminLoginChallenge
                    mode="setup"
                    setupSecret={state.setupSecret}
                    control={control}
                    copyMessage={copyMessage}
                    copyFailed={copyFailed}
                    onCopy={() =>
                      void copyValue(state.setupSecret, 'セットアップキー')
                    }
                  />
                ) : (
                  <AdminLoginChallenge mode={state.mode} control={control} />
                )}
              </div>
            ) : null}

            {error ? (
              <p role="alert" className={plainStatusErrorClass}>
                {error}
              </p>
            ) : null}

            <PrimaryButton
              surface="flat"
              shape="pill"
              type="submit"
              className="whitespace-nowrap"
              loading={isSubmitting}
              loadingLabel="確認中"
            >
              {state.mode === 'password' ? 'ログイン' : '確認'}
            </PrimaryButton>

            {state.mode === 'totp' || state.mode === 'recovery' ? (
              state.mode === 'totp' ? (
                <GhostButton
                  surface="flat"
                  type="button"
                  className="w-full rounded-full whitespace-nowrap"
                  onClick={() => changeMode('recovery')}
                >
                  Recovery Codeを使う
                </GhostButton>
              ) : (
                <GhostButton
                  surface="flat"
                  type="button"
                  className="w-full rounded-full whitespace-nowrap"
                  onClick={() => changeMode('totp')}
                >
                  Authenticatorを使う
                </GhostButton>
              )
            ) : null}
          </form>
        )}
      </Card>
    </div>
  );
}
