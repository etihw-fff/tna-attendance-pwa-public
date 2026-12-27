import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminCompaniesScreen } from './company/AdminCompaniesScreen';
import { AdminCompanyDetailScreen } from './company/AdminCompanyDetailScreen';
import { AdminNewCompanyScreen } from './company/AdminNewCompanyScreen';
import { AdminSecurityScreen } from './security/AdminSecurityScreen';
import { AdminOperationsScreen } from './operations/AdminOperationsScreen';
import { AdminPasswordScreen } from './auth/AdminPasswordScreen';
import { AdminLoginScreen } from './auth/AdminLoginScreen';
import { seedStorybookAdmin } from '../../admin/__mocks__/client';

type Screen =
  | 'companies'
  | 'new-company'
  | 'company-detail'
  | 'security'
  | 'operations'
  | 'password'
  | 'login';
type Scenario = 'normal' | 'empty' | 'error' | 'logout-error';

function Workspace({
  startScreen,
  scenario,
}: {
  startScreen: Screen;
  scenario: Scenario;
}) {
  const [client] = useState(() => {
    seedStorybookAdmin(scenario);
    return new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });
  const [screen, setScreen] = useState<Screen>(startScreen);
  const [companyId, setCompanyId] = useState('demo');

  useEffect(() => {
    const onNavigate = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const href = event.detail?.href;
      if (typeof href !== 'string') return;
      if (href === '/admin') setScreen('companies');
      else if (href === '/admin/companies/new') setScreen('new-company');
      else if (href === '/admin/security') setScreen('security');
      else if (href === '/admin/operations') setScreen('operations');
      else if (href === '/admin/password') setScreen('password');
      else if (href === '/admin/login') setScreen('login');
      else if (href.startsWith('/admin/companies/')) {
        setCompanyId(decodeURIComponent(href.split('/').at(-1) || 'demo'));
        setScreen('company-detail');
      }
    };
    window.addEventListener('tna-storybook-admin-navigation', onNavigate);
    return () =>
      window.removeEventListener('tna-storybook-admin-navigation', onNavigate);
  }, []);

  return (
    <QueryClientProvider client={client}>
      {screen === 'companies' ? <AdminCompaniesScreen /> : null}
      {screen === 'new-company' ? <AdminNewCompanyScreen /> : null}
      {screen === 'company-detail' ? (
        <AdminCompanyDetailScreen companyIdOverride={companyId} />
      ) : null}
      {screen === 'security' ? <AdminSecurityScreen /> : null}
      {screen === 'operations' ? <AdminOperationsScreen /> : null}
      {screen === 'password' ? <AdminPasswordScreen /> : null}
      {screen === 'login' ? <AdminLoginScreen /> : null}
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Flows/AdminWorkspace',
  component: Workspace,
  parameters: { layout: 'fullscreen' },
  args: { startScreen: 'companies', scenario: 'normal' },
  argTypes: {
    startScreen: {
      control: 'select',
      options: [
        'companies',
        'new-company',
        'company-detail',
        'security',
        'operations',
        'password',
        'login',
      ],
    },
    scenario: {
      control: 'radio',
      options: ['normal', 'empty', 'error', 'logout-error'],
    },
  },
  render: (args) => (
    <Workspace key={args.startScreen + args.scenario} {...args} />
  ),
} satisfies Meta<typeof Workspace>;
export default meta;
type Story = StoryObj<typeof meta>;

// Real Admin screens and sheets, with all navigation and data kept in memory.
export const Companies: Story = {};
export const Security: Story = { args: { startScreen: 'security' } };
export const Operations: Story = { args: { startScreen: 'operations' } };
