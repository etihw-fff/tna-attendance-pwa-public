import { useEffect, useRef, useState } from 'react';
import {
  confirmExistingPasskey,
  fetchAccountPasskeyRegistration,
  registerPasskey,
  revokeOwnPasskeys,
} from '../../client/api/passkey';
import { ClientApiError } from '../../client/api/core';
import { hasLocalPasskeyForAccount } from './localPasskeys';
import { DangerButton, GhostButton } from '../../components/ui';
import {
  plainStatusErrorClass,
  softNoticeClass,
} from '../../components/layoutClassNames';

type RegistrationStatus =
  'loading' | 'unregistered' | 'registered' | 'confirmed' | 'unknown';

type PasskeyEnrollmentProps = {
  onPendingChange?: (pending: boolean) => void;
};

export function PasskeyEnrollment({ onPendingChange }: PasskeyEnrollmentProps) {
  const [status, setStatus] = useState<RegistrationStatus>('loading');
  const [count, setCount] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pendingRef = useRef(false);

  useEffect(() => {
    let active = true;
    void fetchAccountPasskeyRegistration()
      .then((ids) => {
        if (!active) return;
        setCount(ids.length);
        if (hasLocalPasskeyForAccount(ids)) setStatus('confirmed');
        else setStatus(ids.length ? 'registered' : 'unregistered');
      })
      .catch(() => {
        if (active) setStatus('unknown');
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const submit = async () => {
    if (pendingRef.current) return;
    if (status !== 'registered' && status !== 'unregistered') return;
    const confirm = status === 'registered';
    pendingRef.current = true;
    setPending(true);
    onPendingChange?.(true);
    setError('');
    setNotice('');
    try {
      if (confirm) {
        await confirmExistingPasskey();
        setNotice('この端末でのパスキー認証に成功しました。');
      } else {
        await registerPasskey();
        setCount(1);
        setNotice('パスキーを登録しました。');
      }
      setStatus('confirmed');
    } catch (reason) {
      const duplicate =
        reason instanceof ClientApiError &&
        reason.code === 'passkey_already_registered';
      if (!confirm && duplicate) {
        try {
          const ids = await fetchAccountPasskeyRegistration();
          setCount(ids.length);
          if (hasLocalPasskeyForAccount(ids)) setStatus('confirmed');
          else setStatus(ids.length ? 'registered' : 'unregistered');
          if (!ids.length) {
            setError(
              '端末のパスキーと登録情報が一致しません。端末の保存状況を確認してください。',
            );
          }
        } catch {
          setStatus('unknown');
        }
      } else {
        const message = '操作に失敗しました';
        setError(reason instanceof Error ? reason.message : message);
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
      onPendingChange?.(false);
    }
  };

  const remove = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    onPendingChange?.(true);
    setError('');
    setNotice('');
    try {
      await revokeOwnPasskeys();
      setCount(0);
      setStatus('unregistered');
      setConfirmDelete(false);
      setNotice('パスキーを削除しました。再登録できます。');
    } catch (reason) {
      const message = '削除できませんでした';
      setError(reason instanceof Error ? reason.message : message);
    } finally {
      pendingRef.current = false;
      setPending(false);
      onPendingChange?.(false);
    }
  };

  const confirmed = status === 'confirmed';
  const registered = status === 'registered';

  return (
    <div className="space-y-4">
      {status === 'loading' ? (
        <p className="text-xs text-white/70">登録状況を確認中</p>
      ) : null}
      {status === 'unknown' ? (
        <>
          <p className={plainStatusErrorClass}>
            登録状況を確認できませんでした。
          </p>
          <GhostButton
            surface="flat"
            className="w-full"
            onClick={() => {
              setStatus('loading');
              setNotice('');
              setAttempt((value) => value + 1);
            }}
          >
            再読み込み
          </GhostButton>
        </>
      ) : null}
      {confirmed || registered ? (
        <div className="space-y-2">
          <p className="text-sm font-bold">登録済み（{count}件）</p>
          {confirmed ? (
            <p className={softNoticeClass}>パスキーは登録済みです。</p>
          ) : (
            <p className="text-xs text-white/70">
              この端末で使う場合は本人確認してください。
            </p>
          )}
        </div>
      ) : null}
      {status === 'unregistered' ? (
        <p className="text-xs text-white/70">
          端末で本人確認してパスキーを登録します。
        </p>
      ) : null}
      {notice ? (
        <p role="status" className={softNoticeClass}>
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={plainStatusErrorClass}>
          {error}
        </p>
      ) : null}
      {!confirmDelete && (registered || status === 'unregistered') ? (
        <GhostButton
          surface="flat"
          className="w-full"
          loading={pending}
          onClick={() => void submit()}
        >
          {registered ? 'この端末で使う' : '登録する'}
        </GhostButton>
      ) : null}
      {registered || confirmed ? (
        confirmDelete ? (
          <div className="space-y-3">
            <p className="text-xs text-white/70">
              登録済みのパスキーをすべて削除します。再登録するまでPINでログインしてください。
            </p>
            <DangerButton loading={pending} onClick={() => void remove()}>
              削除する
            </DangerButton>
            <GhostButton
              surface="flat"
              className="w-full"
              disabled={pending}
              onClick={() => setConfirmDelete(false)}
            >
              キャンセル
            </GhostButton>
          </div>
        ) : (
          <DangerButton
            disabled={pending}
            onClick={() => {
              setNotice('');
              setError('');
              setConfirmDelete(true);
            }}
          >
            パスキーを削除
          </DangerButton>
        )
      ) : null}
    </div>
  );
}
