import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HostHome } from '../../screens/HostHome';
import type { HostSession } from '../../client/api/types';
import { LoginPanel } from '../auth/LoginPanel';
import { demoHostPolicy } from '../../storybook/fixtures';
import { seedStorybookDashboard } from '../../utils/__mocks__/apiClient';

type Scenario = 'normal' | 'error' | 'csv-warning' | 'csv-error';

const initialHost: HostSession = {
  role: 'host',
  hostId: 'host-01',
  companyId: 'storybook-dashboard',
  companyName: 'サンプル株式会社',
  displayName: '管理担当',
  loginName: 'host01',
  companyClosingDayEnabled: true,
  companyClosingDay: null,
  companyPlanCode: demoHostPolicy.planCode,
  companyPlanLabel: demoHostPolicy.planLabel,
  companyTimeRoundingEnabled: true,
  companyTimeRoundingMinutes: 15,
  companyBreakInputMode: demoHostPolicy.breakInputMode,
  companyBreakPresetMinutes: demoHostPolicy.breakPresetMinutes,
  companyOvertimeFeatureEnabled: true,
  companyOvertimeEnabled: true,
  companyOvertimeStartTime: '17:00',
  companyOvertimePolicies: demoHostPolicy.overtimePolicies.map((item) => ({
    ...item,
    companyId: 'storybook-dashboard',
  })),
};

function DashboardDemo({ scenario }: { scenario: Scenario }) {
  const [queryClient] = useState(() => {
    seedStorybookDashboard(scenario);
    return new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });
  const [host, setHost] = useState<HostSession>(initialHost);
  const [loggedOut, setLoggedOut] = useState(false);

  return (
    <QueryClientProvider client={queryClient}>
      {loggedOut ? (
        <div className="grid min-h-[100lvh] place-items-center bg-neutral-950 text-white">
          <LoginPanel
            initialLoginName="host01"
            initialError=""
            onSubmit={async () => setLoggedOut(false)}
          />
        </div>
      ) : (
        <HostHome
          host={host}
          onLogout={() => setLoggedOut(true)}
          onSessionUpdate={(patch) =>
            setHost((current) => ({ ...current, ...patch }))
          }
        />
      )}
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Flows/HostDashboardFlow',
  component: DashboardDemo,
  parameters: { layout: 'fullscreen' },
  args: { scenario: 'normal' },
  argTypes: {
    scenario: {
      control: 'radio',
      options: ['normal', 'error', 'csv-warning', 'csv-error'],
    },
  },
  render: (args) => <DashboardDemo key={args.scenario} {...args} />,
} satisfies Meta<typeof DashboardDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

// The real HostHome keeps its section, sheets, record expansion, user management,
// lock swipe and settings navigation. No real backend or file export is used.
export const MonthlyDashboard: Story = {};
