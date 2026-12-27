import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { seedStorybookOvertimePolicies } from '../../../utils/__mocks__/apiClient';
import { HostOvertimeSettingsForm } from './HostOvertimeSettingsForm';
import { demoHostPolicy } from '../../../storybook/fixtures';
type Scenario =
  | 'success'
  | 'scheduled'
  | 'reconcile-failed'
  | 'history-warning'
  | 'error'
  | 'pending';
const companyIdFor = (scenario: Scenario): string =>
  scenario === 'error'
    ? 'storybook-error'
    : scenario === 'pending'
      ? 'storybook-pending'
      : scenario === 'scheduled'
        ? 'storybook-overtime-scheduled'
        : scenario === 'reconcile-failed'
          ? 'storybook-overtime-reconcile-failed'
          : scenario === 'history-warning'
            ? 'storybook-overtime-history-warning'
            : 'demo';
const scenarioArgType = {
  control: 'radio' as const,
  options: [
    'success',
    'scheduled',
    'reconcile-failed',
    'history-warning',
    'error',
    'pending',
  ],
};

type DemoProps = {
  withHistory: boolean;
  startTime: string;
  scenario: Scenario;
};
function Demo({ withHistory, startTime, scenario }: DemoProps) {
  const companyId = companyIdFor(scenario);
  useEffect(() => {
    seedStorybookOvertimePolicies(
      companyId,
      withHistory ? demoHostPolicy.overtimePolicies : [],
    );
  }, [companyId, withHistory]);
  const [policy, setPolicy] = useState({
    ...demoHostPolicy,
    overtimePolicies: withHistory ? demoHostPolicy.overtimePolicies : [],
    overtimeStartTime: startTime,
  });
  return (
    <div className="max-w-[430px]">
      <HostOvertimeSettingsForm
        companyId={companyId}
        companyPolicy={policy}
        onSessionUpdate={() => {}}
        onCompanyPolicyChange={setPolicy}
        cancelDashboardRequests={() => {}}
        refreshDashboard={async () => {}}
      />
    </div>
  );
}
const defaultArgs: DemoProps = {
  withHistory: true,
  startTime: '17:00',
  scenario: 'success',
};
const meta = {
  title: 'Host/HostOvertimeSettingsForm',
  component: Demo,
  args: defaultArgs,
  argTypes: {
    withHistory: { control: 'boolean' },
    startTime: { control: 'text' },
    scenario: scenarioArgType,
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
const render: Story['render'] = (args) => (
  <Demo key={JSON.stringify(args)} {...args} />
);
export const WithHistory: Story = { render };
