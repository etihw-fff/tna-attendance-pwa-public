import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  mobileScrollableMainClass,
  headerActionIconButtonClass,
  plainStatusErrorClass,
} from '../components/layoutClassNames';
import { Icon } from '../components/Icon';
import { GlobalDocumentStyle } from '../components/GlobalDocumentStyle';
import { AppShell } from '../components/AppShell';
import { Header } from '../components/Header';
import { NetworkBusyIndicator } from '../components/NetworkBusyIndicator';
import { AdminPwaHead } from './AdminPwaHead';
import { goAdmin, adminLogout, setAdminNavigator } from './client';

export type AdminLayoutProps = {
  title?: string;
  children?: ReactNode;
  headerActionMode?: 'password' | 'back';
  onHeaderAction?: () => void;
  floatingAction?: ReactNode;
  overlay?: ReactNode;
  contentInert?: boolean;
};

export function AdminLayout({
  title = 'TNA - admin',
  children,
  headerActionMode = 'password',
  onHeaderAction,
  floatingAction,
  overlay,
  contentInert = false,
}: AdminLayoutProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [logoutError, setLogoutError] = useState('');
  const [leavingForLogin, setLeavingForLogin] = useState(false);

  useEffect(() => setAdminNavigator(router), [router]);

  useEffect(() => {
    // Admin company, security and operations snapshots can become outdated
    // while the PWA is backgrounded. Refresh only the active screen once on
    // a genuine resume; simple focus changes must not trigger extra traffic.
    let wasBackgrounded = document.visibilityState === 'hidden';
    let pageHidePending = false;
    const refreshActiveData = () => {
      if (!wasBackgrounded || document.visibilityState !== 'visible') return;
      wasBackgrounded = false;
      // Refresh the active screen now and mark inactive Admin snapshots stale,
      // so opening security/operations shortly after returning cannot reuse
      // old data inside their 30-second staleTime window.
      void queryClient.invalidateQueries(
        { queryKey: ['admin'], refetchType: 'active' },
        { cancelRefetch: false },
      );
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') wasBackgrounded = true;
      else refreshActiveData();
    };
    const handlePageHide = () => {
      wasBackgrounded = true;
      pageHidePending = true;
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && !pageHidePending) wasBackgrounded = true;
      pageHidePending = false;
      refreshActiveData();
    };
    const handleReconnect = () => {
      if (document.visibilityState !== 'visible') return;
      // Refresh the active screen now and mark inactive Admin snapshots stale,
      // so opening security/operations shortly after returning cannot reuse
      // old data inside their 30-second staleTime window.
      void queryClient.invalidateQueries(
        { queryKey: ['admin'], refetchType: 'active' },
        { cancelRefetch: false },
      );
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', refreshActiveData);
    window.addEventListener('online', handleReconnect);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', refreshActiveData);
      window.removeEventListener('online', handleReconnect);
    };
  }, [queryClient]);

  const handleLogout = async () => {
    if (leavingForLogin) return;
    setLogoutError('');
    setLeavingForLogin(true);
    try {
      await adminLogout();
      goAdmin('/admin/login', { replace: true });
    } catch (error: unknown) {
      setLeavingForLogin(false);
      setLogoutError(
        error instanceof Error ? error.message : 'ログアウトできませんでした',
      );
    }
  };

  const isBackAction = headerActionMode === 'back';
  const headerActionLabel = isBackAction
    ? 'admin画面へ戻る'
    : 'パスワード変更画面を開く';
  const headerAction = (
    <button
      type="button"
      onClick={() => {
        if (onHeaderAction) {
          onHeaderAction();
          return;
        }
        goAdmin(isBackAction ? '/admin' : '/admin/password');
      }}
      title={headerActionLabel}
      className={headerActionIconButtonClass}
      aria-label={headerActionLabel}
    >
      <Icon name={isBackAction ? 'users' : 'key'} className="h-4 w-4" />
    </button>
  );

  return (
    <>
      <AdminPwaHead title={title} />
      <GlobalDocumentStyle />
      <NetworkBusyIndicator />
      <AppShell>
        <Header
          title="admin"
          subtitle="TNA ADMIN"
          onLogout={handleLogout}
          icon="users"
          action={headerAction}
        />
        <main className={mobileScrollableMainClass} inert={contentInert}>
          {logoutError ? (
            <p role="alert" className={plainStatusErrorClass}>
              {logoutError}
            </p>
          ) : null}
          {children}
        </main>
        {floatingAction}
        {overlay}
      </AppShell>
    </>
  );
}

export * from './AdminUi';
