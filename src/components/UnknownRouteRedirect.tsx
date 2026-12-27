'use client';

import { useRouter } from 'next/navigation';
import { AppShell } from './AppShell';
import { GlobalDocumentStyle } from './GlobalDocumentStyle';
import { NetworkBusyIndicator } from './NetworkBusyIndicator';
import { Card, PrimaryButton } from './ui';
import { copyTone } from '../constants';

export type UnknownRouteRedirectProps = {
  destination: '/' | '/admin';
};

export function UnknownRouteRedirect({
  destination,
}: UnknownRouteRedirectProps) {
  const router = useRouter();
  const isAdminDestination = destination === '/admin';

  const handleReturn = () => {
    router.replace(destination);
  };

  return (
    <>
      <GlobalDocumentStyle />
      <NetworkBusyIndicator />
      <AppShell>
        <main className="relative z-10 grid min-h-0 flex-1 place-items-center px-5 text-center">
          <Card className="w-full max-w-sm space-y-4">
            <div className="space-y-2">
              <p className="text-[0.625rem] leading-none font-bold tracking-[0.22em] text-white/35">
                TNA
              </p>
              <h1 className="text-[1.25rem] leading-[1.35] font-bold tracking-[-0.04em]">
                ページが見つかりません
              </h1>
              <p className={copyTone}>
                指定されたページは存在しません。必要な場合は入口へ戻ってください。
              </p>
            </div>
            <PrimaryButton type="button" onClick={handleReturn}>
              {isAdminDestination ? 'admin入口へ戻る' : 'login入口へ戻る'}
            </PrimaryButton>
          </Card>
        </main>
      </AppShell>
    </>
  );
}
