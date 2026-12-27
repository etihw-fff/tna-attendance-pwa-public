import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { BRANDING } from '../../constants';
import { PinInput } from '../../components/PinInput';
import { VisibilityToggleButton } from '../../components/VisibilityToggleButton';
import {
  Card,
  Field,
  FieldGroup,
  GhostButton,
  Input,
  PrimaryButton,
} from '../../components/ui';
import {
  plainStatusErrorClass,
  loginEyebrowClass,
  loginMainClass,
  loginTitleClass,
} from '../../components/layoutClassNames';
import { loginFormSchema } from './loginForm';
import type { LoginFormValues } from './loginForm';

export type LoginPanelProps = {
  animationKey?: string;
  initialLoginName: string;
  initialError: string;
  onSubmit: (values: LoginFormValues) => Promise<void>;
  onPasskeyLogin?: () => Promise<void>;
};

export function LoginPanel({
  animationKey = 'login',
  initialLoginName,
  initialError,
  onSubmit,
  onPasskeyLogin,
}: LoginPanelProps) {
  const [showPin, setShowPin] = useState(false);
  const [passkeyPending, setPasskeyPending] = useState(false);
  const pendingRef = useRef(false);
  const {
    control,
    handleSubmit,
    setError,
    clearErrors,
    resetField,
    getFieldState,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      loginName: initialLoginName,
      pin: '',
    },
  });

  useEffect(() => {
    if (getFieldState('loginName').isDirty) return;
    setValue('loginName', initialLoginName, { shouldDirty: false });
  }, [getFieldState, initialLoginName, setValue]);

  useEffect(() => {
    clearErrors();
    if (initialError) {
      setError('root.server', { type: 'server', message: initialError });
    }
  }, [animationKey, clearErrors, initialError, setError]);

  const submit = async (values: LoginFormValues) => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    clearErrors('root.server');
    try {
      await onSubmit(values);
      resetField('pin');
    } catch (error) {
      setError('root.server', {
        type: 'server',
        message:
          error instanceof Error ? error.message : 'ログインできませんでした',
      });
    } finally {
      pendingRef.current = false;
    }
  };

  const submitPasskey = async () => {
    if (!onPasskeyLogin || pendingRef.current) return;
    pendingRef.current = true;
    setPasskeyPending(true);
    clearErrors();
    try {
      await onPasskeyLogin();
    } catch (error) {
      setError('root.server', {
        type: 'server',
        message:
          error instanceof Error ? error.message : 'ログインできませんでした',
      });
    } finally {
      pendingRef.current = false;
      setPasskeyPending(false);
    }
  };

  const errorMessage =
    errors.loginName?.message ||
    errors.pin?.message ||
    errors.root?.server?.message ||
    '';

  return (
    <main className={loginMainClass}>
      <div data-tna-login-panel>
        <div className="mb-8 select-none">
          <p className={loginEyebrowClass}>{BRANDING.loginEyebrow}</p>
          <p className={loginTitleClass}>{BRANDING.loginHeadline}</p>
        </div>
        <Card surface="flat" data-tna-login-card>
          <form
            className="space-y-4"
            onSubmit={(event) => void handleSubmit(submit)(event)}
            noValidate
          >
            <Field label="user名" labelClassName="select-none">
              <Controller
                name="loginName"
                control={control}
                render={({ field }) => (
                  <Input
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    type="text"
                    placeholder="例：tanaka01"
                    autoComplete="username"
                    disabled={passkeyPending || isSubmitting}
                  />
                )}
              />
            </Field>
            <FieldGroup label="4桁PIN" labelClassName="select-none">
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-2">
                <Controller
                  name="pin"
                  control={control}
                  render={({ field }) => (
                    <PinInput
                      aria-label="4桁PIN"
                      name={field.name}
                      value={field.value}
                      onValueChange={field.onChange}
                      onBlur={field.onBlur}
                      visible={showPin}
                      placeholder="0000"
                      autoComplete="off"
                      disabled={passkeyPending || isSubmitting}
                    />
                  )}
                />
                <VisibilityToggleButton
                  visible={showPin}
                  onClick={() => setShowPin((value) => !value)}
                  label="PIN"
                />
              </div>
            </FieldGroup>
            {errorMessage ? (
              <p role="alert" className={plainStatusErrorClass}>
                {errorMessage}
              </p>
            ) : null}
            <PrimaryButton
              surface="flat"
              shape="pill"
              type="submit"
              disabled={passkeyPending}
              loading={isSubmitting}
              loadingLabel="ログイン中"
            >
              ログイン
            </PrimaryButton>
            {onPasskeyLogin ? (
              <GhostButton
                surface="flat"
                shape="pill"
                className="w-full"
                type="button"
                disabled={isSubmitting}
                loading={passkeyPending}
                loadingLabel="本人確認中"
                onClick={() => void submitPasskey()}
              >
                パスキーでログイン
              </GhostButton>
            ) : null}
          </form>
        </Card>
      </div>
    </main>
  );
}
