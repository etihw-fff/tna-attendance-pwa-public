import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { AdminSecurityHistoryCard } from './AdminSecurityHistoryCard';
import { securityEvent, longName } from '../../../storybook/fixtures';
function HistoryDemo({ mode }: { mode: string }) {
  const events =
    mode === 'empty'
      ? []
      : mode === 'long'
        ? [{ ...securityEvent, id: 'event-5', action: longName }]
        : mode === 'mixed'
          ? many
          : [securityEvent];
  return <AdminSecurityHistoryCard events={events} />;
}
const meta = {
  title: 'Admin/AdminSecurityHistoryCard',
  component: HistoryDemo,
  args: { mode: 'events' },
  argTypes: {
    mode: {
      control: 'select',
      options: ['events', 'mixed', 'empty', 'long'],
    },
  },
} satisfies Meta<typeof HistoryDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
const many = [
  securityEvent,
  {
    ...securityEvent,
    id: 'event-2',
    outcome: 'failure' as const,
    source: 'management' as const,
    action: 'user.pin.update',
  },
  {
    ...securityEvent,
    id: 'event-3',
    outcome: 'blocked' as const,
    action: 'admin.login',
  },
  {
    ...securityEvent,
    id: 'event-4',
    outcome: 'info' as const,
    action: 'company.suspend',
  },
];
export const MixedOutcomes: Story = { args: { mode: 'mixed' } };
