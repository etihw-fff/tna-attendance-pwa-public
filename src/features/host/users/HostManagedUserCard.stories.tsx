import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { HostManagedUserCard } from './HostManagedUserCard';
import { demoUser, longName } from '../../../storybook/fixtures';
import {
  hostUserEditFormSchema,
  isHostUserEditPinReadyForVerification,
} from './hostUserForms';
const meta = {
  title: 'Host/HostManagedUserCard',
  component: UserCardDemo,
  args: { mode: 'interactive' },
  argTypes: {
    mode: {
      control: 'select',
      options: [
        'interactive',
        'long',
        'revealed',
        'editing',
        'deactivation',
        'pending',
      ],
    },
  },
  render: (args) => <UserCardDemo key={args.mode} {...args} />,
} satisfies Meta<typeof UserCardDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function UserCardDemo({ mode }: { mode: string }) {
  const [deactivated, setDeactivated] = useState(false);
  const [user, setUser] = useState(
    mode === 'long'
      ? {
          ...demoUser,
          displayName: longName,
          loginName: 'long_login_name_1234567890123456',
        }
      : demoUser,
  );
  const [editing, setEditing] = useState(
    mode === 'editing' || mode === 'pending',
  );
  const [editError, setEditError] = useState(
    mode === 'editing' ? '入力内容を確認してください' : '',
  );
  const [showEditPin, setShowEditPin] = useState(false);
  const [deactivating, setDeactivating] = useState(mode === 'deactivation');
  const [storedPin, setStoredPin] = useState('1234');
  const [pin, setPin] = useState(mode === 'revealed' ? '1234' : '');
  const [fields, setFields] = useState({
    displayName: user.displayName,
    loginName: user.loginName,
    pin: '',
  });
  if (deactivated) {
    return (
      <p role="status">利用停止したuserは一覧から除外されました（デモ）</p>
    );
  }
  return (
    <div className="max-w-[430px]">
      <HostManagedUserCard
        user={user}
        isDeactivationTarget={deactivating}
        isEditing={editing}
        revealedPin={pin}
        isUserRequestPending={mode === 'pending'}
        userRequestTargetId={mode === 'pending' ? user.id : null}
        editDisplayName={fields.displayName}
        editLoginName={fields.loginName}
        editPin={fields.pin}
        showEditPin={showEditPin}
        actionError=""
        editError={editError}
        isEditPinReadyForVerification={() =>
          isHostUserEditPinReadyForVerification(fields)
        }
        onRevealUserPin={async () => setPin(storedPin)}
        onHideRevealedUserPin={() => setPin('')}
        onStartEditUser={(target) => {
          if (editing) {
            setEditing(false);
            return;
          }
          setDeactivating(false);
          setFields({
            displayName: target.displayName,
            loginName: target.loginName,
            pin: '',
          });
          setShowEditPin(false);
          setEditError('');
          setEditing(true);
        }}
        onToggleUserDeactivation={() => {
          setEditing(false);
          setDeactivating((v) => !v);
        }}
        onEditDisplayNameChange={(v) =>
          setFields((s) => ({ ...s, displayName: v }))
        }
        onEditLoginNameChange={(v) =>
          setFields((s) => ({ ...s, loginName: v }))
        }
        onEditPinChange={(v) => setFields((s) => ({ ...s, pin: v }))}
        onToggleEditPin={() => setShowEditPin((value) => !value)}
        onCancelEdit={() => setEditing(false)}
        onSaveEditUser={async () => {
          const parsed = hostUserEditFormSchema.safeParse(fields);
          if (!parsed.success) {
            setEditError(
              parsed.error.issues[0]?.message || '入力内容を確認してください',
            );
            return;
          }
          setUser((previous) => ({
            ...previous,
            displayName: parsed.data.displayName,
            loginName: parsed.data.loginName,
          }));
          if (parsed.data.pin) {
            setStoredPin(parsed.data.pin);
            setPin('');
          }
          setEditError('');
          setEditing(false);
        }}
        onCancelUserDeactivation={() => setDeactivating(false)}
        onDeactivateUser={async () => {
          setDeactivating(false);
          setDeactivated(true);
        }}
      />
    </div>
  );
}
export const Interactive: Story = {};
export const PinRevealed: Story = { args: { mode: 'revealed' } };
export const EditingAndError: Story = { args: { mode: 'editing' } };
export const Deactivation: Story = { args: { mode: 'deactivation' } };
