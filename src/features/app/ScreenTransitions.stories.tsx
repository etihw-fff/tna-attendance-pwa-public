import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type {
  HostSession,
  NormalizedAttendanceRecord,
} from '../../client/api/types';
import { AppShell } from '../../components/AppShell';
import { LoginPanel } from '../auth/LoginPanel';
import { UserHome } from '../../screens/UserHome';
import { HostHome } from '../../screens/HostHome';
import { AuthenticatedScreenEntranceContext } from './AuthenticatedScreenEntranceContext';
import {
  loginScreenTransition,
  authenticatedScreenTransition,
} from './screenTransitions';
import { seedStorybookDashboard } from '../../utils/__mocks__/apiClient';
import {
  demoUser,
  demoRecord,
  incompleteRecord,
  demoHostPolicy,
  makeStorybookSavedRecord,
} from '../../storybook/fixtures';

type TargetRole = 'user' | 'host';
type Screen = 'login' | TargetRole;

// prettier-ignore
const sampleHost: HostSession = {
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
  companyOvertimePolicies: demoHostPolicy.overtimePolicies.map((policy) => ({
    ...policy,
    companyId: 'storybook-dashboard',
  })),
};

// Keep this full-screen transition harness structurally aligned with App.tsx.
// prettier-ignore
function TransitionPreview({ targetRole }: { targetRole: TargetRole }) {
  const [queryClient] = useState(() => {
    seedStorybookDashboard('normal');
    return new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });
  const [screen, setScreen] = useState<Screen>('login');
  const [completedEntranceKey, setCompletedEntranceKey] = useState<
    string | null
  >(null);
  const [host, setHost] = useState<HostSession>(sampleHost);
  const [records, setRecords] = useState<NormalizedAttendanceRecord[]>([
    demoRecord,
    incompleteRecord,
  ]);
  const transition =
    screen === 'login' ? loginScreenTransition : authenticatedScreenTransition;
  const isEntering = screen !== 'login' && completedEntranceKey !== screen;

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <AnimatePresence
          mode="wait"
          initial={false}
          onExitComplete={() => setCompletedEntranceKey(null)}
        >
          <motion.div
            key={screen}
            className="h-[100lvh] w-[100dvw]"
            data-tna-screen-transition={
              screen === 'login' ? 'login' : 'authenticated'
            }
            initial={transition.initial}
            animate={transition.animate}
            exit={transition.exit}
            transition={transition.transition}
            onAnimationComplete={() => {
              if (screen !== 'login') setCompletedEntranceKey(screen);
            }}
          >
            <AuthenticatedScreenEntranceContext.Provider value={isEntering}>
              {screen === 'login' ? (
                <AppShell>
                  <LoginPanel
                    initialLoginName={
                      targetRole === 'host' ? 'host01' : demoUser.loginName
                    }
                    initialError=""
                    onSubmit={async () => setScreen(targetRole)}
                  />
                </AppShell>
              ) : screen === 'user' ? (
                <UserHome
                  user={{
                    id: demoUser.id,
                    companyId: demoUser.companyId,
                    name: demoUser.displayName,
                  }}
                  companyName="サンプル株式会社"
                  closingDay={null}
                  timeRoundingMinutes={15}
                  breakInputMode="both"
                  breakPresetMinutes={[0, 15, 30, 45, 60]}
                  overtimeFeatureEnabled={true}
                  overtimeEnabled={true}
                  overtimeStartTime="17:00"
                  overtimePolicies={demoHostPolicy.overtimePolicies}
                  records={records}
                  monthlyLocks={[]}
                  recordsLoaded={true}
                  recordsError=""
                  upsertRecord={async (userId, draft) => {
                    const previous = records.find(
                      (record) => record.date === draft.date,
                    );
                    const saved = makeStorybookSavedRecord({
                      previous,
                      draft,
                      companyId: demoUser.companyId,
                      userId,
                    });
                    setRecords((current) => [
                      ...current.filter((record) => record.date !== draft.date),
                      saved,
                    ]);
                    return saved;
                  }}
                  deleteRecord={async (id) => {
                    setRecords((current) =>
                      current.filter((record) => record.id !== id),
                    );
                  }}
                  onLogout={() => setScreen('login')}
                />
              ) : (
                <HostHome
                  host={host}
                  onLogout={() => setScreen('login')}
                  onSessionUpdate={(patch) =>
                    setHost((current) => ({ ...current, ...patch }))
                  }
                />
              )}
            </AuthenticatedScreenEntranceContext.Provider>
          </motion.div>
        </AnimatePresence>
      </MotionConfig>
    </QueryClientProvider>
  );
}

// prettier-ignore
const meta = {
  title: 'Flows/ScreenTransitions',
  component: TransitionPreview,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'ControlsでUser／Hostを選択し、ログインフォームを送信して実画面への遷移を確認します。ヘッダーのログアウトでも同じ本番遷移を確認できます。認証・API通信は行いません。',
      },
    },
  },
  args: { targetRole: 'user' },
  argTypes: {
    targetRole: { control: 'radio', options: ['user', 'host'] },
  },
  render: (args) => <TransitionPreview key={args.targetRole} {...args} />,
} satisfies Meta<typeof TransitionPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LoginAndLogout: Story = {};
