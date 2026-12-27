import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostTimeRoundingSettingsForm } from './HostTimeRoundingSettingsForm';
import { demoHostPolicy } from '../../../storybook/fixtures';
import type { HostCompanyPolicyState } from '../types';
type Scenario = 'success' | 'error' | 'pending';
const companyIdFor = (scenario: Scenario): string =>
  scenario === 'error'
    ? 'storybook-error'
    : scenario === 'pending'
      ? 'storybook-pending'
      : 'demo';
const scenarioArgType = {
  control: 'radio' as const,
  options: ['success', 'error', 'pending'],
};

type DemoProps = { minutes: 1 | 15 | 60; scenario: Scenario };
function Demo({ minutes, scenario }: DemoProps) {
  const [policy, setPolicy] = useState<HostCompanyPolicyState>({
    ...demoHostPolicy,
    timeRoundingMinutes: minutes,
  });
  return (
    <div className="max-w-[430px]">
      <HostTimeRoundingSettingsForm
        companyId={companyIdFor(scenario)}
        companyPolicy={policy}
        onSessionUpdate={() => {}}
        onCompanyPolicyChange={setPolicy}
        cancelDashboardRequests={() => {}}
        refreshDashboard={async () => {}}
      />
    </div>
  );
}
const defaultArgs: DemoProps = { minutes: 15, scenario: 'success' };
const meta = {
  title: 'Host/HostTimeRoundingSettingsForm',
  component: Demo,
  args: defaultArgs,
  argTypes: {
    minutes: { control: 'select', options: [1, 15, 60] },
    scenario: scenarioArgType,
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
const render: Story['render'] = (args) => (
  <Demo key={JSON.stringify(args)} {...args} />
);
export const TimeUnits: Story = { render };
