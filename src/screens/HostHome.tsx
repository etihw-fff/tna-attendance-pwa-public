import { useRef, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { HostBottomSheet } from '../components/HostBottomSheet';
import { FloatingSheetTrigger } from '../components/FloatingSheetTrigger';
import { HostBottomNavigation } from '../features/host/HostBottomNavigation';
import { PasskeyHeader } from '../features/auth/PasskeyHeader';
import {
  headerActionIconButtonClass,
  plainStatusErrorClass,
  hostScrollableMainClass,
  softNoticeClass,
} from '../components/layoutClassNames';
import { Icon } from '../components/Icon';
import { HostSettingsScreen } from '../features/host/settings/HostSettingsScreen';
import {
  HostUserCreateSheetContent,
  HostUserManagementSection,
} from '../features/host/users/HostUserManagementSection';
import { useHostUserManagement } from '../features/host/users/useHostUserManagement';
import {
  HostMonthlyManagement,
  HostPeriodLockControl,
} from '../features/host/dashboard/HostMonthlyManagement';
import type { HostMonthlyManagementModel } from '../features/host/dashboard/types';
import { HostMonthlySummary } from '../features/host/dashboard/HostMonthlySummary';
import { HostUserRecordPanel } from '../features/host/dashboard/HostUserRecordPanel';
import { useHostDashboardController } from '../features/host/dashboard/useHostDashboardController';
import { useHostExport } from '../features/host/dashboard/useHostExport';
import { useHostUserRecordPanel } from '../features/host/dashboard/useHostUserRecordPanel';
import type { HostSession } from '../client/api/types';
import type { HostSessionUpdate } from '../features/host/types';

type HostHomeProps = {
  host: HostSession;
  onLogout: () => void | Promise<void>;
  onSessionUpdate: HostSessionUpdate;
};

export function HostHome({ host, onLogout, onSessionUpdate }: HostHomeProps) {
  const hostDisplayName = host.displayName;
  const hostLoginId = host.loginName;
  const [hostView, setHostView] = useState<'dashboard' | 'settings'>(
    'dashboard',
  );
  // Keep this in component state, not storage: every fresh host session
  // starts on the monthly overview, regardless of the previous tab.
  const [activeSection, setActiveSection] = useState<'monthly' | 'users'>(
    'monthly',
  );
  const mainRef = useRef<HTMLElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const dashboard = useHostDashboardController(host);
  const companyName = dashboard.companyName;
  const [selectedYear, selectedMonth] = dashboard.month.split('-');
  const selectedMonthLabel = `${selectedYear}年${Number(selectedMonth)}月`;
  const recordPanel = useHostUserRecordPanel({
    historicalUsers: dashboard.historicalUsers,
    monthRecordsByUserId: dashboard.monthRecordsByUserId,
  });
  const userManagement = useHostUserManagement({
    companyId: dashboard.companyId,
    companyUsers: dashboard.managedUsers,
    userLimit: dashboard.userLimit,
    managedUsersLoaded: dashboard.managedUsersLoaded,
    managedUsersError: dashboard.managedUsersError,
    cancelDashboardRequests: dashboard.cancelDashboardRequests,
    updateDashboard: dashboard.updateDashboard,
    refreshDashboard: dashboard.refreshDashboard,
    closeUserRecordPanel: recordPanel.closeUserRecordPanel,
    onCreateSuccess: () => setSheetOpen(false),
  });
  const hostExport = useHostExport({
    companyId: dashboard.companyId,
    month: dashboard.month,
    summary: dashboard.summary,
    showMonthOvertimeColumns: dashboard.showMonthOvertimeColumns,
    overtimePolicies: dashboard.companyPolicy.overtimePolicies,
    overtimePolicyFallback: dashboard.overtimePolicyFallback,
    renderedUserRecordId: recordPanel.renderedUserRecordId,
    renderedUserRecordUser: recordPanel.renderedUserRecordUser,
    renderedUserMonthRecords: recordPanel.renderedUserMonthRecords,
    monthRecordsByUserId: dashboard.monthRecordsByUserId,
  });

  const commitDraftMonth = (value: string) => {
    if (dashboard.isPeriodLockPending) return;
    if (!dashboard.commitDraftMonth(value)) return;
    hostExport.clearExportMessages();
    recordPanel.closeUserRecordPanel();
  };

  const monthlyManagementModel: HostMonthlyManagementModel = {
    roundingLabel: dashboard.roundingLabel,
    draftMonth: dashboard.draftMonth,
    currentSelectablePeriod: dashboard.currentSelectablePeriod,
    closingDay: dashboard.closingDay,
    periodValue: dashboard.month,
    selectedPeriodRangeLabel: dashboard.selectedPeriodRangeLabel,
    isCurrentPeriodLocked: Boolean(dashboard.periodLock),
    periodLockLoaded: dashboard.periodLockLoaded,
    isPeriodLockPending: dashboard.isPeriodLockPending,
    isPeriodLockRefreshing: dashboard.isPeriodLockRefreshing,
    periodLockError: dashboard.periodLockError,
    recordsLoaded: dashboard.recordsLoaded,
    incompleteMonthRecords: dashboard.incompleteMonthRecords,
    onDraftMonthChange: dashboard.setDraftMonth,
    onCommitDraftMonth: commitDraftMonth,
    onChangePeriodLock: dashboard.changePeriodLock,
  };

  const closeSheet = () => {
    setSheetOpen(false);
    if (activeSection === 'monthly') {
      dashboard.setDraftMonth(dashboard.month);
    }
  };

  const selectUserRecords = (userId: string) => {
    recordPanel.selectUserRecords(userId);
  };

  const selectSection = (section: 'monthly' | 'users') => {
    if (dashboard.isPeriodLockPending || activeSection === section) return;

    // Remove temporary panels belonging to the section being left.
    if (section === 'users') {
      recordPanel.closeUserRecordPanel();
      hostExport.clearExportMessages();
    } else {
      userManagement.clearTransientSelection();
    }

    setSheetOpen(false);
    mainRef.current?.scrollTo(0, 0);
    setActiveSection(section);
  };

  const openSettings = () => {
    if (dashboard.isPeriodLockPending) return;
    setSheetOpen(false);
    setHostView('settings');
    userManagement.clearTransientSelection();
    recordPanel.closeUserRecordPanel();
    hostExport.clearExportMessages();
  };

  const hostSettingsAction = (
    <button
      type="button"
      disabled={dashboard.isPeriodLockPending}
      onClick={() => {
        if (dashboard.isPeriodLockPending) return;
        if (hostView === 'settings') {
          setHostView('dashboard');
          return;
        }
        openSettings();
      }}
      title={hostView === 'settings' ? '管理画面へ戻る' : '設定'}
      className={headerActionIconButtonClass}
      aria-label={hostView === 'settings' ? '管理画面へ戻る' : '設定'}
    >
      <Icon
        name={hostView === 'settings' ? 'users' : 'key'}
        className="h-4 w-4"
      />
    </button>
  );

  if (hostView === 'settings') {
    return (
      <HostSettingsScreen
        companyId={dashboard.companyId}
        companyName={companyName}
        hostDisplayName={hostDisplayName}
        hostLoginId={hostLoginId}
        companyPolicy={dashboard.companyPolicy}
        onLogout={onLogout}
        headerAction={hostSettingsAction}
        onBackToDashboard={() => setHostView('dashboard')}
        onSessionUpdate={onSessionUpdate}
        onCompanyPolicyChange={dashboard.updateCompanyPolicy}
        onClosingDayChange={dashboard.refreshAfterClosingDayChange}
        cancelDashboardRequests={dashboard.cancelDashboardRequests}
        refreshDashboard={dashboard.refreshDashboard}
      />
    );
  }

  return (
    <AppShell>
      <PasskeyHeader
        title="host"
        subtitle={companyName}
        onLogout={onLogout}
        icon="users"
        action={hostSettingsAction}
      />
      <main
        ref={mainRef}
        inert={sheetOpen}
        className={hostScrollableMainClass}
        data-tna-host-active-section={activeSection}
      >
        {activeSection === 'monthly' ? (
          <>
            {hostExport.exportError ? (
              <p role="alert" className={plainStatusErrorClass}>
                {hostExport.exportError}
              </p>
            ) : hostExport.exportWarning ? (
              <p role="status" aria-live="polite" className={softNoticeClass}>
                {hostExport.exportWarning}
              </p>
            ) : null}

            <HostMonthlySummary
              model={{
                periodLabel: selectedMonthLabel,
                periodValue: dashboard.month,
                currentSelectablePeriod: dashboard.currentSelectablePeriod,
                onShiftMonth: (direction) => {
                  if (!dashboard.shiftSelectedMonth(direction)) return;
                  hostExport.clearExportMessages();
                  recordPanel.closeUserRecordPanel();
                },
                periodControl: (
                  <HostPeriodLockControl model={monthlyManagementModel} />
                ),
                recordsLoaded: dashboard.recordsLoaded,
                recordsError: dashboard.recordsError,
                isDashboardRefreshing: dashboard.isDashboardRefreshing,
                isPeriodLockPending: dashboard.isPeriodLockPending,
                onRefreshDashboard: dashboard.refreshDashboard,
                summary: dashboard.summary,
                selectedUserRecordId: recordPanel.selectedUserRecordId,
                showMonthOvertimeColumns: dashboard.showMonthOvertimeColumns,
                onSelectUserRecords: selectUserRecords,
                renderUserRecordPanel: (item) => (
                  <HostUserRecordPanel
                    model={{
                      isOpen: true,
                      selectedUserRecordId: item.user.id,
                      renderedUserRecordId: item.user.id,
                      renderedUserRecordUser: item.user,
                      renderedUserMonthRecords:
                        dashboard.monthRecordsByUserId.get(item.user.id) || [],
                      isContentVisible:
                        recordPanel.selectedUserRecordId === item.user.id &&
                        recordPanel.isUserRecordContentVisible,
                      selectedPeriodRangeLabel:
                        dashboard.selectedPeriodRangeLabel,
                      recordsLoaded: dashboard.recordsLoaded,
                      recordsError: dashboard.recordsError,
                      isDashboardRefreshing: dashboard.isDashboardRefreshing,
                      overtimePolicies:
                        dashboard.companyPolicy.overtimePolicies,
                      overtimePolicyFallback: dashboard.overtimePolicyFallback,
                      onTransitionClosed: recordPanel.handleTransitionClosed,
                      onShowContent: recordPanel.showContent,
                      onExport: () => hostExport.exportUserRecords(item.user),
                    }}
                  />
                ),
                onExportSummary: hostExport.exportSummary,
              }}
            />
          </>
        ) : (
          <HostUserManagementSection model={userManagement.model} />
        )}
      </main>

      <HostBottomNavigation
        activeSection={activeSection}
        sheetOpen={sheetOpen}
        disabled={dashboard.isPeriodLockPending}
        onSelect={selectSection}
      />

      <FloatingSheetTrigger
        role="host"
        activeSection={activeSection}
        expanded={sheetOpen}
        disabled={sheetOpen || dashboard.isPeriodLockPending}
        onClick={() => {
          if (!dashboard.isPeriodLockPending) setSheetOpen(true);
        }}
      />

      <HostBottomSheet
        open={sheetOpen}
        title={activeSection === 'monthly' ? '対象月を選択' : 'ユーザーを追加'}
        onClose={closeSheet}
        dismissDisabled={
          dashboard.isPeriodLockPending ||
          (activeSection === 'users' &&
            userManagement.model.isUserRequestPending)
        }
        initialHeight={activeSection === 'monthly' ? 320 : 464}
      >
        {activeSection === 'monthly' ? (
          <HostMonthlyManagement
            model={monthlyManagementModel}
            onDone={() => setSheetOpen(false)}
          />
        ) : (
          <HostUserCreateSheetContent model={userManagement.model} />
        )}
      </HostBottomSheet>
    </AppShell>
  );
}
