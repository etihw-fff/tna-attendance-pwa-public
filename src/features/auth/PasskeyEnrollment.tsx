import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  confirmExistingPasskey,
  fetchAccountPasskeyRegistration,
  registerPasskey,
} from '../../client/api/passkey';
import { hasLocalPasskey, subscribeLocalPasskeys } from './localPasskeys';
import { GhostButton, Card } from '../../components/ui';
import {
  plainStatusErrorClass,
  softNoticeClass,
} from '../../components/layoutClassNames';
import { usePasskeyAvailability } from './usePasskeyAvailability';

export function PasskeyEnrollment() {
  const available = usePasskeyAvailability();
  const localRegistered = useSyncExternalStore(
    subscribeLocalPasskeys,
    hasLocalPasskey,
    () => false,
  );
  const [accountRegistered, setAccountRegistered] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const pendingRef = useRef(false);

  useEffect(() => {
    if (!available || localRegistered) return;
    let active = true;
    void fetchAccountPasskeyRegistration()
      .then((registered) => {
        if (active) setAccountRegistered(registered);
      })
      .catch(() => {
        // Registration and PIN login remain available.
      });
    return () => {
      active = false;
    };
  }, [available, localRegistered]);

  if (!available) return null;

  const submit = async (confirm = false) => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError('');
    setSuccess(false);
    try {
      if (confirm) await confirmExistingPasskey();
      else await registerPasskey();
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
            端末で本人確認すると、次回からパスキーでログインできます。
          </p>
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
            loading={pending}
            loadingLabel="登録中"
          >
            登録する
          </GhostButton>
          {accountRegistered && !localRegistered ? (
            <GhostButton
              type="button"
              surface="flat"
              className="w-full"
              disabled={pending}
              onClick={() => void submit(true)}
            >
              登録済みのパスキーを確認
            </GhostButton>
          ) : null}
        </form>
      </details>
    </Card>
  );
}
