import { useRef, useState } from 'react';
import { registerPasskey } from '../../client/api/passkey';
import { Field, Input, GhostButton, Card } from '../../components/ui';
import {
  plainStatusErrorClass,
  softNoticeClass,
} from '../../components/layoutClassNames';
import { usePasskeyAvailability } from './usePasskeyAvailability';

export function PasskeyEnrollment({
  approver,
}: {
  approver: 'Host' | 'Admin';
}) {
  const available = usePasskeyAvailability();
  const [grant, setGrant] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const pendingRef = useRef(false);

  if (!available) return null;

  const submit = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError('');
    setSuccess(false);
    try {
      await registerPasskey(grant.trim());
      setGrant('');
      setSuccess(true);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '登録できませんでした',
      );
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <Card surface="flat" className="mt-4">
      <details>
        <summary className="cursor-pointer text-sm font-bold">
          パスキーを登録
        </summary>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <p className="text-xs text-white/70">
            {approver}
            から受け取った登録許可コードを入力してください。登録後は対応端末で本人確認してログインできます。
          </p>
          <Field label="登録許可コード">
            <Input
              type="password"
              value={grant}
              onChange={(event) => setGrant(event.target.value)}
              disabled={pending}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={43}
            />
          </Field>
          {error ? (
            <p role="alert" className={plainStatusErrorClass}>
              {error}
            </p>
          ) : null}
          {success ? (
            <p role="status" className={softNoticeClass}>
              パスキーを登録しました。
            </p>
          ) : null}
          <GhostButton
            type="submit"
            surface="flat"
            className="w-full"
            disabled={!/^[A-Za-z0-9_-]{43}$/u.test(grant.trim())}
            loading={pending}
            loadingLabel="登録中"
          >
            登録する
          </GhostButton>
        </form>
      </details>
    </Card>
  );
}
