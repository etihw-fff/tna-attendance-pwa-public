import { Card, GhostButton } from '../../components/ui';
import { plainStatusErrorClass } from '../../components/layoutClassNames';
export function SessionCheckErrorPanel({
  error,
  onRetry,
}: {
  error: string;
  onRetry: () => void | Promise<void>;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-neutral-950 px-5 text-white">
      <Card
        surface="flat"
        className="w-full max-w-md space-y-4 p-6 text-center"
      >
        <p role="alert" className={plainStatusErrorClass}>
          ログイン状態を確認できませんでした。{error}
        </p>
        <GhostButton
          surface="flat"
          shape="pill"
          type="button"
          className="w-full"
          onClick={() => void onRetry()}
        >
          再試行
        </GhostButton>
      </Card>
    </main>
  );
}
export function LogoutErrorToast({ error }: { error: string }) {
  return (
    <div
      role="alert"
      className={`fixed inset-x-4 bottom-4 z-[100] mx-auto max-w-lg rounded-2xl bg-neutral-900 shadow-none ${plainStatusErrorClass}`}
    >
      {error}
    </div>
  );
}
