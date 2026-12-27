import { useEffect, useState } from 'react';
import { GhostButton } from '../../components/ui';
import type { PasskeyManagementResponse } from '../../client/api/passkey';

export function PasskeyGrantResult({
  grant,
  onDismiss,
}: {
  grant: NonNullable<PasskeyManagementResponse['grant']>;
  onDismiss: () => void;
}) {
  const [copyError, setCopyError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(
      onDismiss,
      Math.max(0, grant.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [grant.expiresAt, onDismiss]);

  const copy = async () => {
    if (Date.now() >= grant.expiresAt) {
      onDismiss();
      return;
    }
    try {
      await navigator.clipboard.writeText(grant.token);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div className="mt-3 grid gap-2 rounded-2xl bg-white/5 p-3">
      <p className="text-xs text-white/70">
        本人にのみ渡してください。発行から10分間有効・1回限りです。
      </p>
      <code className="text-sm break-all select-all">{grant.token}</code>
      <GhostButton type="button" surface="flat" onClick={() => void copy()}>
        {copied ? 'コピー済み' : '登録許可コードをコピー'}
      </GhostButton>
      {copyError ? (
        <p role="alert" className="text-xs">
          コピーできませんでした。コードを選択してコピーしてください。
        </p>
      ) : null}
      <GhostButton type="button" surface="flat" onClick={onDismiss}>
        表示を閉じる
      </GhostButton>
    </div>
  );
}
