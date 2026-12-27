import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { AdminCompanyTechnicalCard } from './AdminCompanyTechnicalCard';
import { adminCompany, longName } from '../../../storybook/fixtures';

type Mode = 'multiple' | 'long' | 'empty';

const log = {
  requestId: 'request-0001',
  action: 'company.update',
  status: 'failed' as const,
  updatedAt: 1794300000000,
  errorCode: 'server_error',
  errorMessage: 'デモエラーです',
};

function Preview({ mode }: { mode: Mode }) {
  const internalApiLogs =
    mode === 'empty'
      ? []
      : mode === 'long'
        ? [{ ...log, errorMessage: longName + longName }]
        : [
            log,
            {
              ...log,
              requestId: 'request-0002',
              status: 'processing' as const,
              errorCode: null,
              errorMessage: null,
            },
            {
              ...log,
              requestId: 'request-0003',
              status: 'succeeded' as const,
              errorCode: null,
              errorMessage: null,
            },
          ];

  return (
    <AdminCompanyTechnicalCard
      company={{
        ...adminCompany,
        status: mode === 'long' ? 'inactive' : 'active',
        suspendedReason: mode === 'long' ? longName : null,
        suspendedAt: mode === 'long' ? 1794300000000 : null,
        internalApiLogs,
      }}
    />
  );
}

const meta = {
  title: 'Admin/AdminCompanyTechnicalCard',
  component: Preview,
  args: { mode: 'multiple' },
  argTypes: {
    mode: { control: 'radio', options: ['multiple', 'long', 'empty'] },
  },
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const MultipleLogs: Story = {};
