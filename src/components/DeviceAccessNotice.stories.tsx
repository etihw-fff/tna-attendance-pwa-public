import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { DeviceAccessNotice } from './DeviceAccessNotice';

type Status = 'blocked-browser' | 'blocked-device' | 'blocked-landscape';

const copies: Record<Status, { title: string; message: string }> = {
  'blocked-browser': {
    title: 'ホーム画面から開いてください',
    message:
      'この勤怠管理はPWA専用です。ブラウザでは利用できません。ホーム画面に追加したアイコンから開いてください。',
  },
  'blocked-device': {
    title: 'スマホ・タブレットでご利用ください',
    message:
      'このアプリはタッチ操作のスマホ・タブレット専用です。PCでは利用できません。',
  },
  'blocked-landscape': {
    title: '縦向きでご利用ください',
    message:
      'スマートフォンでは縦向きでの利用を前提にしています。端末を縦向きに戻してください。',
  },
};

function Preview({ status }: { status: Status }) {
  return <DeviceAccessNotice status={status} {...copies[status]} />;
}

const meta = {
  title: 'Shared/DeviceAccessNotice',
  component: Preview,
  args: { status: 'blocked-browser' },
  argTypes: {
    status: {
      control: 'radio',
      options: ['blocked-browser', 'blocked-device', 'blocked-landscape'],
    },
  },
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BlockedBrowser: Story = {};
