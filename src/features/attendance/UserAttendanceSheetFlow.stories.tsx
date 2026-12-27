import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import type { NormalizedAttendanceRecord } from '../../client/api/types';
import { UserHome } from '../../screens/UserHome';
import { LoginPanel } from '../auth/LoginPanel';
import { todayISO } from '../../utils/dateTime';
import type { UserRecordDraft } from './user/useUserAttendanceController';
import {
  demoUser,
  demoRecord,
  incompleteRecord,
  demoHostPolicy,
  makeStorybookSavedRecord,
} from '../../storybook/fixtures';

type Scenario = 'normal' | 'today-exists' | 'initial-error' | 'stale-error';
type StoryProps = { scenario: Scenario };

const profile = {
  id: demoUser.id,
  companyId: demoUser.companyId,
  name: demoUser.displayName,
};

function Demo({ scenario }: StoryProps) {
  const [records, setRecords] = useState<NormalizedAttendanceRecord[]>(() => [
    demoRecord,
    incompleteRecord,
    ...(scenario === 'today-exists'
      ? [
          {
            ...demoRecord,
            id: 'today-record',
            date: todayISO(),
            updatedAt: Date.now(),
          },
        ]
      : []),
  ]);
  const [loadError, setLoadError] = useState(
    scenario === 'initial-error' || scenario === 'stale-error',
  );
  const [loggedOut, setLoggedOut] = useState(false);
  const [loaded, setLoaded] = useState(scenario !== 'initial-error');

  if (loggedOut) {
    return (
      <div className="grid min-h-[100lvh] place-items-center bg-neutral-950 text-white">
        <LoginPanel
          initialLoginName={demoUser.loginName}
          initialError=""
          onSubmit={async () => setLoggedOut(false)}
        />
      </div>
    );
  }

  return (
    <UserHome
      user={profile}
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
      recordsLoaded={loaded && !loadError}
      recordsError={loadError ? '最新の勤怠記録を取得できませんでした' : ''}
      onRefreshRecords={() => {
        setLoadError(false);
        setLoaded(true);
      }}
      upsertRecord={async (userId: string, draft: UserRecordDraft) => {
        const previous = records.find((item) => item.date === draft.date);
        const saved = makeStorybookSavedRecord({
          previous,
          draft,
          companyId: demoUser.companyId,
          userId,
        });
        setRecords((current) => [
          ...current.filter((item) => item.date !== draft.date),
          saved,
        ]);
        return saved;
      }}
      deleteRecord={async (recordId) => {
        setRecords((current) => current.filter((item) => item.id !== recordId));
      }}
      onLogout={() => setLoggedOut(true)}
    />
  );
}

const meta = {
  title: 'Flows/UserAttendanceSheetFlow',
  component: Demo,
  parameters: { layout: 'fullscreen' },
  args: { scenario: 'normal' },
  argTypes: {
    scenario: {
      control: 'radio',
      options: ['normal', 'today-exists', 'initial-error', 'stale-error'],
    },
  },
  render: (args) => <Demo key={args.scenario} {...args} />,
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

// The actual user screen, not an isolated form: tap the plus button,
// edit a record from history, delete it, and observe the sheet exit.
export const CreateFromHistory: Story = {};
export const EditFromHistory: Story = { args: { scenario: 'today-exists' } };
