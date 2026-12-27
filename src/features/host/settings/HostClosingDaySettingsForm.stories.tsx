import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostClosingDaySettingsForm } from './HostClosingDaySettingsForm';
import { demoHostPolicy } from '../../../storybook/fixtures';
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

type DemoProps = { closingDay: number | null; scenario: Scenario };
function Demo({ closingDay, scenario }: DemoProps) {
  const [policy, setPolicy] = useState({ ...demoHostPolicy, closingDay });
  return (
    <div className="max-w-[430px]">
      <HostClosingDaySettingsForm
        companyId={companyIdFor(scenario)}
        companyPolicy={policy}
        onSessionUpdate={() => {}}
        onCompanyPolicyChange={setPolicy}
        cancelDashboardRequests={() => {}}
        refreshDashboard={async () => {}}
        onClosingDayChange={() => {}}
      />
    </div>
  );
}
const defaultArgs: DemoProps = { closingDay: null, scenario: 'success' };
const meta = {
  title: 'Host/HostClosingDaySettingsForm',
  component: Demo,
  args: defaultArgs,
  argTypes: {
    closingDay: { control: 'select', options: [null, 15, 30] },
    scenario: scenarioArgType,
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
const render: Story['render'] = (args) => (
  <Demo key={JSON.stringify(args)} {...args} />
);
export const MonthEnd: Story = { render };
