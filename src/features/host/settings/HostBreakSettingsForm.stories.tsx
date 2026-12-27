import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { seedStorybookBreakPresets } from '../../../utils/__mocks__/apiClient';
import { HostBreakSettingsForm } from './HostBreakSettingsForm';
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

type BreakMode = 'both' | 'select' | 'manual';
type DemoProps = { mode: BreakMode; scenario: Scenario };
function Demo({ mode, scenario }: DemoProps) {
  const companyId = companyIdFor(scenario);
  useEffect(() => {
    seedStorybookBreakPresets(companyId, demoHostPolicy.breakPresetMinutes);
  }, [companyId]);
  const [policy, setPolicy] = useState<HostCompanyPolicyState>({
    ...demoHostPolicy,
    breakInputMode: mode,
  });
  return (
    <div className="max-w-[430px]">
      <HostBreakSettingsForm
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
const defaultArgs: DemoProps = { mode: 'both', scenario: 'success' };
const meta = {
  title: 'Host/HostBreakSettingsForm',
  component: Demo,
  args: defaultArgs,
  argTypes: {
    mode: { control: 'select', options: ['both', 'select', 'manual'] },
    scenario: scenarioArgType,
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
const render: Story['render'] = (args) => (
  <Demo key={JSON.stringify(args)} {...args} />
);
export const BreakModes: Story = { render };
