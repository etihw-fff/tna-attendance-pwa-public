import { useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { HostHome } from './screens/HostHome';
import { LoginScreen } from './screens/LoginScreen';
import { UserHome } from './screens/UserHome';
import { AppShell } from './components/AppShell';
import {
  SessionCheckErrorPanel,
  LogoutErrorToast,
} from './features/app/AppFeedback';
import { GlobalDocumentStyle } from './components/GlobalDocumentStyle';
import { NetworkBusyIndicator } from './components/NetworkBusyIndicator';
import { useAttendanceAppController } from './features/app/useAttendanceAppController';
import {
  authenticatedScreenTransition,
  loginScreenTransition,
} from './features/app/screenTransitions';
import { AuthenticatedScreenEntranceContext } from './features/app/AuthenticatedScreenEntranceContext';

export default function AttendanceMobilePWA() {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [completedEntranceKey, setCompletedEntranceKey] = useState<
    string | null
  >(null);
  const {
    session,
    sessionChecked,
    activeUser,
    userRecords,
    userMonthlyLocks,
    userRecordsLoaded,
    userRecordsError,
    refreshUserRecords,
    loginScreenKey,
    loginNotice,
    sessionCheckError,
    logoutError,
    handleLogin,
    handleSessionUpdate,
    handleLogout,
    checkCurrentSession,
    upsertUserRecord,
    deleteUserRecord,
  } = useAttendanceAppController();

  const animatedLogout = async (): Promise<void> => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await handleLogout();
    } finally {
      window.requestAnimationFrame(() => setIsLoggingOut(false));
    }
  };

  if (!sessionChecked) {
    return (
      <AppShell>
        <GlobalDocumentStyle ready={false} />
        <NetworkBusyIndicator />
      </AppShell>
    );
  }

  if (sessionCheckError) {
    return (
      <MotionConfig reducedMotion="user">
        <AppShell>
          <GlobalDocumentStyle />
          <NetworkBusyIndicator />
          <SessionCheckErrorPanel
            error={sessionCheckError}
            onRetry={checkCurrentSession}
          />
        </AppShell>
      </MotionConfig>
    );
  }

  let screenKey = `login-${loginScreenKey}`;
  let screen = (
    <LoginScreen
      animationKey={`login-${loginScreenKey}`}
      initialError={loginNotice}
      onLogin={handleLogin}
    />
  );

  if (session?.role === 'host') {
    screenKey = `host-${session.companyId}-${session.hostId}`;
    screen = (
      <HostHome
        host={session}
        onLogout={animatedLogout}
        onSessionUpdate={handleSessionUpdate}
      />
    );
  } else if (session?.role === 'user' && activeUser) {
    const companyId = session.companyId;
    screenKey = `user-${companyId}-${activeUser.id}`;
    screen = (
      <UserHome
        user={activeUser}
        companyName={session.companyName}
        closingDay={session.companyClosingDay}
        timeRoundingMinutes={session.companyTimeRoundingMinutes}
        breakInputMode={session.companyBreakInputMode}
        breakPresetMinutes={session.companyBreakPresetMinutes}
        overtimeFeatureEnabled={session.companyOvertimeFeatureEnabled}
        overtimeEnabled={session.companyOvertimeEnabled}
        overtimeStartTime={session.companyOvertimeStartTime}
        overtimePolicies={session.companyOvertimePolicies}
        records={userRecords}
        monthlyLocks={userMonthlyLocks}
        recordsLoaded={userRecordsLoaded}
        recordsError={userRecordsError}
        onRefreshRecords={refreshUserRecords}
        upsertRecord={(userId, payload) =>
          upsertUserRecord(userId, payload, companyId)
        }
        deleteRecord={deleteUserRecord}
        onLogout={animatedLogout}
      />
    );
  }

  const isLoginScreen = screenKey.startsWith('login-');
  const screenTransition = isLoginScreen
    ? loginScreenTransition
    : authenticatedScreenTransition;
  const isAuthenticatedScreenEntering =
    !isLoginScreen && completedEntranceKey !== screenKey;

  return (
    <MotionConfig reducedMotion="user">
      <GlobalDocumentStyle />
      <NetworkBusyIndicator />
      <AnimatePresence
        mode="wait"
        initial={false}
        onExitComplete={() => setCompletedEntranceKey(null)}
      >
        <motion.div
          key={screenKey}
          data-tna-screen-transition={isLoginScreen ? 'login' : 'authenticated'}
          className="h-[100lvh] w-[100dvw]"
          initial={screenTransition.initial}
          animate={screenTransition.animate}
          exit={screenTransition.exit}
          transition={screenTransition.transition}
          onAnimationComplete={() => {
            if (!isLoginScreen) setCompletedEntranceKey(screenKey);
          }}
        >
          <AuthenticatedScreenEntranceContext.Provider
            value={isAuthenticatedScreenEntering}
          >
            {screen}
          </AuthenticatedScreenEntranceContext.Provider>
        </motion.div>
      </AnimatePresence>
      {logoutError ? <LogoutErrorToast error={logoutError} /> : null}
    </MotionConfig>
  );
}
