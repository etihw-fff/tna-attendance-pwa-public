import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostUserManagementSection } from './HostUserManagementSection';
import {
  userManagementModel,
  demoUser,
  longName,
} from '../../../storybook/fixtures';
import {
  hostUserEditFormSchema,
  isHostUserEditPinReadyForVerification,
} from './hostUserForms';
const meta = {
  title: 'Host/HostUserManagementSection',
  component: UserListDemo,
  args: { mode: 'users' },
  argTypes: {
    mode: {
      control: 'select',
      options: ['users', 'empty', 'loading', 'error', 'many'],
    },
  },
  render: (args) => <UserListDemo key={args.mode} {...args} />,
} satisfies Meta<typeof UserListDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function UserListDemo({ mode }: { mode: string }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [deactivate, setDeactivate] = useState<string | null>(null);
  const [deactivatedIds, setDeactivatedIds] = useState<string[]>([]);
  const [editError, setEditError] = useState('');
  const [showEditPin, setShowEditPin] = useState(false);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [storedPins, setStoredPins] = useState<Record<string, string>>({});
  const [loadRecovered, setLoadRecovered] = useState(false);
  const [draft, setDraft] = useState({
    displayName: '',
    loginName: '',
    pin: '',
  });
  const [edited, setEdited] = useState<
    Record<string, { displayName: string; loginName: string }>
  >({});
  const isFetchError = mode === 'error' && !loadRecovered;
  const users =
    mode === 'empty' || mode === 'loading' || isFetchError
      ? []
      : mode === 'many'
        ? [
            demoUser,
            ...Array.from({ length: 10 }, (_, i) => ({
              ...demoUser,
              id: 'user-' + i,
              loginName: 'demo' + i,
              displayName: i === 0 ? longName : 'サンプルユーザー ' + i,
            })),
          ]
        : [demoUser];
  const activeUsers = users.filter((user) => !deactivatedIds.includes(user.id));
  const model = {
    ...userManagementModel,
    userLimitLabel: `${activeUsers.length} / 30`,
    companyUsers: activeUsers.map((user) => ({
      ...user,
      ...edited[user.id],
    })),
    editDisplayName: draft.displayName,
    editLoginName: draft.loginName,
    editPin: draft.pin,
    editError,
    showEditPin,
    isEditPinReadyForVerification: () =>
      isHostUserEditPinReadyForVerification(draft),
    managedUsersLoaded: mode !== 'loading' && !isFetchError,
    managedUsersError: isFetchError ? 'ユーザー一覧の取得に失敗しました' : '',
    onRetryManagedUsers: () => setLoadRecovered(true),
    editingUserId: edit,
    deactivationTargetUserId: deactivate,
    revealedPins: pins,
    onStartEditUser: (user: typeof demoUser) => {
      if (edit === user.id) {
        setEdit(null);
        return;
      }
      setDeactivate(null);
      setEdit(user.id);
      setEditError('');
      setShowEditPin(false);
      setDraft({
        displayName: user.displayName,
        loginName: user.loginName,
        pin: '',
      });
    },
    onEditDisplayNameChange: (value: string) =>
      setDraft((prev) => ({ ...prev, displayName: value })),
    onEditLoginNameChange: (value: string) =>
      setDraft((prev) => ({ ...prev, loginName: value })),
    onEditPinChange: (value: string) =>
      setDraft((prev) => ({ ...prev, pin: value })),
    onToggleEditPin: () => setShowEditPin((value) => !value),
    onSaveEditUser: async (user: typeof demoUser) => {
      const parsed = hostUserEditFormSchema.safeParse(draft);
      if (!parsed.success) {
        setEditError(
          parsed.error.issues[0]?.message || '入力内容を確認してください',
        );
        return;
      }
      setEdited((prev) => ({
        ...prev,
        [user.id]: {
          displayName: parsed.data.displayName,
          loginName: parsed.data.loginName,
        },
      }));
      if (parsed.data.pin) {
        setStoredPins((previous) => ({
          ...previous,
          [user.id]: parsed.data.pin,
        }));
        setPins((previous) => ({ ...previous, [user.id]: '' }));
      }
      setEditError('');
      setEdit(null);
    },
    onCancelEdit: () => setEdit(null),
    onToggleUserDeactivation: (id: string) => {
      setEdit(null);
      setDeactivate((v) => (v === id ? null : id));
    },
    onCancelUserDeactivation: () => setDeactivate(null),
    onDeactivateUser: async (id: string) => {
      setDeactivatedIds((previous) =>
        previous.includes(id) ? previous : [...previous, id],
      );
      setDeactivate(null);
    },
    onRevealUserPin: async (u: typeof demoUser) =>
      setPins((v) => ({ ...v, [u.id]: storedPins[u.id] ?? '1234' })),
    onHideRevealedUserPin: (id: string) => setPins((v) => ({ ...v, [id]: '' })),
  };
  return (
    <div className="max-w-[430px]">
      <HostUserManagementSection model={model} />
    </div>
  );
}
export const Users: Story = {};
export const FetchError: Story = { args: { mode: 'error' } };
