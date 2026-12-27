import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminSessionsCard } from './AdminSessionsCard';
import { adminSession } from '../../../storybook/fixtures';
const meta = {
  title: 'Admin/AdminSessionsCard',
  component: Sessions,
  args: { mode: 'current' },
  argTypes: {
    mode: {
      control: 'select',
      options: ['current', 'multiple', 'empty', 'busy'],
    },
  },
} satisfies Meta<typeof Sessions>;
export default meta;
type Story = StoryObj<typeof meta>;
function Sessions({ mode }: { mode: string }) {
  const [sessions, setSessions] = useState(
    mode === 'empty'
      ? []
      : mode === 'multiple' || mode === 'busy'
        ? [
            adminSession,
            { ...adminSession, id: 'session-2', current: false },
            { ...adminSession, id: 'session-3', current: false },
          ]
        : [adminSession],
  );
  return (
    <AdminSessionsCard
      sessions={sessions}
      busy={mode === 'busy'}
      onAction={(action) => {
        if (action.type === 'logoutOthers')
          setSessions((xs) => xs.filter((x) => x.current));
        else setSessions((xs) => xs.filter((x) => x.id !== action.sessionId));
      }}
    />
  );
}
const render: Story['render'] = (args) => (
  <Sessions key={args.mode} {...args} />
);
export const Multiple: Story = { render, args: { mode: 'multiple' } };
