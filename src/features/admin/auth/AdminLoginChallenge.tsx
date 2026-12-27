import { Controller } from 'react-hook-form';
import type { Control } from 'react-hook-form';
import { CopyFeedback } from '../../../components/CopyFeedback';
import { NumericCodeInput } from '../../../components/NumericCodeInput';
import { SectionCardHeader } from '../../../components/featureUi';
import { Field, GhostButton, Input } from '../../../components/ui';
import { metaTone } from '../../../constants';
import { flatInsetPanelClass } from '../../../components/layoutClassNames';
import { ADMIN_TOTP_DIGITS } from '../../../utils/adminTotpContract';
import type { AdminLoginFormValues } from './adminLoginForm';

type AdminLoginChallengeBaseProps = {
  control: Control<AdminLoginFormValues>;
};

export type AdminLoginChallengeProps = AdminLoginChallengeBaseProps &
  (
    | {
        mode: 'setup';
        setupSecret: string;
        copyMessage: string;
        copyFailed: boolean;
        onCopy: () => void;
      }
    | { mode: 'totp' | 'recovery' }
  );

export function AdminLoginChallenge(props: AdminLoginChallengeProps) {
  const { mode, control } = props;

  if (mode === 'setup') {
    return (
      <>
        <div className={`grid gap-3 ${flatInsetPanelClass}`}>
          <SectionCardHeader
            surface="flat"
            title="Authenticatorを登録"
            description="初回だけ、Authenticatorアプリへセットアップキーを登録します。"
            icon="key"
          />
          <p className={metaTone}>
            下のキーをAuthenticatorへ登録し、アプリに表示された6桁の数字を「Authenticator
            6桁コード」へ入力してください。
          </p>
          <div className="rounded-xl bg-black/20 px-3 py-3">
            <p className="mb-2 text-[0.625rem] font-semibold tracking-[0.1em] text-white/35">
              セットアップキー
            </p>
            <code className="block text-[0.8125rem] font-semibold tracking-[0.045em] break-all text-white/80 select-text">
              {props.setupSecret}
            </code>
          </div>
          <GhostButton
            surface="flat"
            type="button"
            className="w-full rounded-full whitespace-nowrap"
            onClick={props.onCopy}
          >
            セットアップキーをコピー
          </GhostButton>
          <CopyFeedback text={props.copyMessage} failed={props.copyFailed} />
        </div>
        <Field label="Authenticator 6桁コード">
          <Controller
            name="mfaCode"
            control={control}
            render={({ field }) => (
              <NumericCodeInput
                name={field.name}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                length={ADMIN_TOTP_DIGITS}
                autoComplete="one-time-code"
              />
            )}
          />
        </Field>
      </>
    );
  }

  if (mode === 'totp') {
    return (
      <>
        <p className={`${metaTone} px-1`}>
          Authenticatorアプリに現在表示されている6桁の数字を入力してください。
        </p>
        <Field label="Authenticator 6桁コード">
          <Controller
            name="mfaCode"
            control={control}
            render={({ field }) => (
              <NumericCodeInput
                name={field.name}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                length={ADMIN_TOTP_DIGITS}
                autoComplete="one-time-code"
              />
            )}
          />
        </Field>
      </>
    );
  }

  return (
    <>
      <p className={`${metaTone} tna-text-warning px-1`}>
        Authenticatorが使えない場合だけ、保存してある未使用のRecovery
        Codeを1つ入力します。
      </p>
      <Field label="非常用Recovery Code">
        <Controller
          name="recoveryCode"
          control={control}
          render={({ field }) => (
            <Input
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              autoComplete="one-time-code"
            />
          )}
        />
      </Field>
    </>
  );
}
