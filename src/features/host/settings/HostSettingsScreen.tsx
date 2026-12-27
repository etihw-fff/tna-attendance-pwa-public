import type { ReactNode } from 'react';
import { useState } from 'react';
import { AppShell } from '../../../components/AppShell';
import { PasskeyEnrollment } from '../../auth/PasskeyEnrollment';
import { Header } from '../../../components/Header';
import { BackButton } from '../../../components/ui';
import { mobileScrollableMainClass } from '../../../components/layoutClassNames';
import { HostBasicSettingsForm } from './HostBasicSettingsForm';
import { HostBreakSettingsForm } from './HostBreakSettingsForm';
import { HostClosingDaySettingsForm } from './HostClosingDaySettingsForm';
import { HostOvertimeSettingsForm } from './HostOvertimeSettingsForm';
import { HostSettingsMenu } from './HostSettingsMenu';
import type { HostSettingsSection } from './HostSettingsMenu';
import { HostTimeRoundingSettingsForm } from './HostTimeRoundingSettingsForm';
import type {
  AsyncVoidAction,
  HostCompanyPolicySetter,
  HostCompanyPolicyState,
  HostSessionUpdate,
} from '../types';

export type HostSettingsScreenProps = {
  companyId: string;
  companyName: string;
  hostDisplayName: string;
  hostLoginId: string;
  companyPolicy: HostCompanyPolicyState;
  onLogout: () => void | Promise<void>;
  headerAction?: ReactNode;
  onBackToDashboard: () => void;
  onSessionUpdate: HostSessionUpdate;
  onCompanyPolicyChange: HostCompanyPolicySetter;
  onClosingDayChange: () => void;
  cancelDashboardRequests: () => void;
  refreshDashboard: AsyncVoidAction;
};

type SettingsSection = 'menu' | HostSettingsSection;

export function HostSettingsScreen({
  companyId,
  companyName,
  hostDisplayName,
  hostLoginId,
  companyPolicy,
  onLogout,
  headerAction,
  onBackToDashboard,
  onSessionUpdate,
  onCompanyPolicyChange,
  onClosingDayChange,
  cancelDashboardRequests,
  refreshDashboard,
}: HostSettingsScreenProps) {
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>('menu');

  const handleSettingsBack = () => {
    if (settingsSection === 'menu') {
      onBackToDashboard();
      return;
    }
    setSettingsSection('menu');
  };

  const settingsBackButtonLabel =
    settingsSection === 'menu' ? '管理画面へ戻る' : '設定一覧へ戻る';

  const sharedSettingsProps = {
    companyId,
    companyPolicy,
    onSessionUpdate,
    onCompanyPolicyChange,
    cancelDashboardRequests,
    refreshDashboard,
  };

  return (
    <AppShell>
      <Header
        title="host"
        subtitle={companyName}
        onLogout={onLogout}
        icon="users"
        action={headerAction}
      />
      <main className={mobileScrollableMainClass}>
        <BackButton surface="flat" onClick={handleSettingsBack}>
          {settingsBackButtonLabel}
        </BackButton>

        {settingsSection === 'menu' ? (
          <HostSettingsMenu
            closingDayEnabled={companyPolicy.closingDayEnabled}
            timeRoundingEnabled={companyPolicy.timeRoundingEnabled}
            overtimeFeatureEnabled={companyPolicy.overtimeFeatureEnabled}
            onSelect={setSettingsSection}
          />
        ) : null}

        {settingsSection === 'menu' ? (
          <PasskeyEnrollment approver="Admin" />
        ) : null}

        {settingsSection === 'basic' ? (
          <HostBasicSettingsForm
            companyId={companyId}
            companyName={companyName}
            hostDisplayName={hostDisplayName}
            hostLoginId={hostLoginId}
            onSessionUpdate={onSessionUpdate}
            cancelDashboardRequests={cancelDashboardRequests}
            refreshDashboard={refreshDashboard}
          />
        ) : null}

        {settingsSection === 'closingDay' && companyPolicy.closingDayEnabled ? (
          <HostClosingDaySettingsForm
            {...sharedSettingsProps}
            onClosingDayChange={onClosingDayChange}
          />
        ) : null}

        {settingsSection === 'timeRounding' &&
        companyPolicy.timeRoundingEnabled ? (
          <HostTimeRoundingSettingsForm {...sharedSettingsProps} />
        ) : null}

        {settingsSection === 'break' ? (
          <HostBreakSettingsForm {...sharedSettingsProps} />
        ) : null}

        {settingsSection === 'overtime' &&
        companyPolicy.overtimeFeatureEnabled ? (
          <HostOvertimeSettingsForm {...sharedSettingsProps} />
        ) : null}
      </main>
    </AppShell>
  );
}
