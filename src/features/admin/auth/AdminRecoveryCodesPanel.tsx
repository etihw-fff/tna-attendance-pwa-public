import { CopyFeedback } from '../../../components/CopyFeedback';
import { SectionCardHeader } from '../../../components/featureUi';
import { GhostButton, PrimaryButton } from '../../../components/ui';
import { metaTone } from '../../../constants';
import { flatInsetPanelClass } from '../../../components/layoutClassNames';
import { RecoveryCodeList } from '../../../admin/RecoveryCodeList';

export type AdminRecoveryCodesPanelProps = {
  codes: string[];
  copyMessage: string;
  copyFailed: boolean;
  onCopy: () => void;
  onContinue: () => void;
};

export function AdminRecoveryCodesPanel({
  codes,
  copyMessage,
  copyFailed,
  onCopy,
  onContinue,
}: AdminRecoveryCodesPanelProps) {
  return (
    <div className="grid gap-4">
      <SectionCardHeader
        surface="flat"
        title="Recovery Codeを保存"
        description="Authenticatorが使えないときだけ使う、一回限りの非常用コードです。"
        icon="key"
      />
      <div className={`grid gap-3 ${flatInsetPanelClass}`}>
        <p className={`${metaTone} tna-text-warning`}>
          今ここで入力するコードではありません。{codes.length}
          個すべてを安全な場所へ保存してください。各Codeは1回だけ使用できます。
        </p>
        <RecoveryCodeList codes={codes} />
        <GhostButton
          surface="flat"
          className="w-full rounded-full whitespace-nowrap"
          onClick={onCopy}
        >
          {codes.length}個をまとめてコピー
        </GhostButton>
        <CopyFeedback text={copyMessage} failed={copyFailed} />
      </div>
      <PrimaryButton
        surface="flat"
        shape="pill"
        className="whitespace-nowrap"
        onClick={onContinue}
      >
        保存してAdminへ
      </PrimaryButton>
    </div>
  );
}
