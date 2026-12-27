import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { seedStorybookHostIdentity } from '../../../utils/__mocks__/apiClient';
import { HostBasicSettingsForm } from './HostBasicSettingsForm';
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

type DemoProps = {
  companyName: string;
  hostDisplayName: string;
  hostLoginId: string;
  scenario: Scenario;
};
function Demo({
  companyName,
  hostDisplayName,
  hostLoginId,
  scenario,
}: DemoProps) {
  const companyId = companyIdFor(scenario);
  const [identity, setIdentity] = useState({
    companyId,
    companyName,
    hostDisplayName,
    hostLoginId,
  });
  const [reloginNotice, setReloginNotice] = useState('');
  useEffect(() => {
    seedStorybookHostIdentity(identity.companyId, {
      companyName: identity.companyName,
      displayName: identity.hostDisplayName,
      loginName: identity.hostLoginId,
    });
  }, [identity]);
  useEffect(() => {
    const onSessionInvalid = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const detail = event.detail;
      if (!detail || typeof detail !== 'object') return;
      if ('message' in detail && typeof detail.message === 'string') {
        setReloginNotice(detail.message);
      }
    };
    window.addEventListener('tna-session-invalid', onSessionInvalid);
    return () =>
      window.removeEventListener('tna-session-invalid', onSessionInvalid);
  }, []);
  return (
    <div className="max-w-[430px]">
      <HostBasicSettingsForm
        companyId={identity.companyId}
        companyName={identity.companyName}
        hostDisplayName={identity.hostDisplayName}
        hostLoginId={identity.hostLoginId}
        onSessionUpdate={(patch) => {
          setIdentity((current) => ({
            companyId: patch.companyId ?? current.companyId,
            companyName: patch.companyName ?? current.companyName,
            hostDisplayName: patch.displayName ?? current.hostDisplayName,
            hostLoginId: patch.loginName ?? current.hostLoginId,
          }));
          setReloginNotice('');
        }}
        cancelDashboardRequests={() => {}}
        refreshDashboard={async () => {}}
      />
      <p role="status" className="mt-3 text-xs text-white/60">
        保存済み：{identity.companyName} / {identity.hostDisplayName}
      </p>
      {reloginNotice ? (
        <p role="alert" className="mt-2 text-xs text-white/80">
          Storybookデモ：{reloginNotice}
        </p>
      ) : null}
    </div>
  );
}
const defaultArgs: DemoProps = {
  companyName: 'サンプル株式会社',
  hostDisplayName: '管理担当',
  hostLoginId: 'host01',
  scenario: 'success',
};
const meta = {
  title: 'Host/HostBasicSettingsForm',
  component: Demo,
  args: defaultArgs,
  argTypes: {
    companyName: { control: 'text' },
    hostDisplayName: { control: 'text' },
    hostLoginId: { control: 'text' },
    scenario: scenarioArgType,
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
const render: Story['render'] = (args) => (
  <Demo key={JSON.stringify(args)} {...args} />
);
export const InteractiveEdit: Story = { render };
export const ErrorAndStatus: Story = {
  render,
  args: { hostLoginId: 'invalid login id' },
  parameters: {
    docs: {
      description: {
        story:
          '無効なhostログインIDで入力エラーを確認できます。修正後、Controlsのscenarioをerror／pending／successに切り替え、保存ボタンでサーバー失敗・処理中・保存完了を確認します。すべてStorybook専用モックです。',
      },
    },
  },
};
