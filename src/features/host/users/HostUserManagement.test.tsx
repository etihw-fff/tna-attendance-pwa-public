/** @jest-environment jsdom */

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { HostUserCreateCard } from './HostUserCreateCard';
import { HostManagedUserCard } from './HostManagedUserCard';
import { HostUserManagementSection } from './HostUserManagementSection';
import { hostUserCreateFormSchema } from './hostUserForms';
import type { NormalizedUser } from '../../../client/api/types';
import { reauthenticateHost } from '../../../utils/apiClient';

jest.mock('../../../utils/apiClient', () => ({
  reauthenticateHost: jest.fn(),
}));

const mockedReauthenticateHost = jest.mocked(reauthenticateHost);

function CreateHarness({ onCreateUser }: { onCreateUser: () => void }) {
  const [displayName, setDisplayName] = useState('');
  const [loginName, setLoginName] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const isValidDraft = hostUserCreateFormSchema.safeParse({
    displayName,
    loginName,
    pin,
  }).success;
  return (
    <HostUserCreateCard
      displayName={displayName}
      loginName={loginName}
      pin={pin}
      showCreatePin={showPin}
      isUserRequestPending={false}
      isUserLimitReached={false}
      error=""
      userRequestTargetId={null}
      userRequestLabel=""
      validateCreateForVerification={() => isValidDraft}
      onDisplayNameChange={setDisplayName}
      onLoginNameChange={setLoginName}
      onPinChange={setPin}
      onToggleCreatePin={() => setShowPin((value) => !value)}
      onCreateUser={onCreateUser}
    />
  );
}

const managedUser: NormalizedUser = {
  id: 'user-1',
  companyId: 'company-1',
  displayName: '山田 太郎',
  loginName: 'yamada01',
  isActive: true,
  createdAt: 1,
  updatedAt: 1,
};

const managedUserProps = {
  user: managedUser,
  isDeactivationTarget: false,
  isEditing: false,
  revealedPin: '',
  isUserRequestPending: false,
  userRequestTargetId: null,
  editDisplayName: '山田 太郎',
  editLoginName: 'yamada01',
  editPin: '',
  showEditPin: false,
  actionError: '',
  editError: '',
  isEditPinReadyForVerification: () => false,
  onRevealUserPin: jest.fn(),
  onHideRevealedUserPin: jest.fn(),
  onStartEditUser: jest.fn(),
  onToggleUserDeactivation: jest.fn(),
  onEditDisplayNameChange: jest.fn(),
  onEditLoginNameChange: jest.fn(),
  onEditPinChange: jest.fn(),
  onToggleEditPin: jest.fn(),
  onCancelEdit: jest.fn(),
  onSaveEditUser: jest.fn(),
  onCancelUserDeactivation: jest.fn(),
  onDeactivateUser: jest.fn(),
};

type HostUserManagementModel = ComponentProps<
  typeof HostUserManagementSection
>['model'];

const createSectionModel = (
  overrides: Partial<HostUserManagementModel> = {},
): HostUserManagementModel => ({
  userListRef: createRef<HTMLDivElement>(),
  userLimitLabel: '0 / ∞',
  displayName: '',
  loginName: '',
  pin: '',
  showCreatePin: false,
  isUserRequestPending: false,
  isUserLimitReached: false,
  error: '',
  userRequestTargetId: null,
  userRequestLabel: '',
  validateCreateForVerification: () => false,
  managedUsersError: '',
  managedUsersLoaded: false,
  companyUsers: [],
  deactivationTargetUserId: null,
  editingUserId: null,
  revealedPins: {},
  managedUserErrors: {},
  editDisplayName: '',
  editLoginName: '',
  editPin: '',
  showEditPin: false,
  editError: '',
  isEditPinReadyForVerification: () => false,
  onDisplayNameChange: jest.fn(),
  onLoginNameChange: jest.fn(),
  onPinChange: jest.fn(),
  onToggleCreatePin: jest.fn(),
  onCreateUser: jest.fn(),
  onRevealUserPin: jest.fn(),
  onHideRevealedUserPin: jest.fn(),
  onStartEditUser: jest.fn(),
  onToggleUserDeactivation: jest.fn(),
  onEditDisplayNameChange: jest.fn(),
  onEditLoginNameChange: jest.fn(),
  onEditPinChange: jest.fn(),
  onToggleEditPin: jest.fn(),
  onCancelEdit: jest.fn(),
  onSaveEditUser: jest.fn(),
  onCancelUserDeactivation: jest.fn(),
  onDeactivateUser: jest.fn(),
  ...overrides,
});

describe('Host user management UI', () => {
  beforeEach(() => {
    mockedReauthenticateHost.mockReset();
    mockedReauthenticateHost.mockResolvedValue({ ok: true });
  });

  test('keeps unresolved dashboard state from looking like an unlimited empty company', () => {
    render(
      <HostUserManagementSection
        model={createSectionModel({
          managedUsersError: '情報を取得できませんでした',
        })}
      />,
    );

    expect(screen.getByText(/登録user/u)).toHaveTextContent('登録user 確認中');
    expect(
      screen.queryByRole('button', { name: 'userを追加' }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(
      '情報を取得できませんでした',
    );
  });

  test('does not invoke the create mutation when draft validation fails', async () => {
    const user = userEvent.setup();
    const onCreateUser = jest.fn();
    render(<CreateHarness onCreateUser={onCreateUser} />);

    await user.click(screen.getByRole('button', { name: 'userを追加' }));

    expect(onCreateUser).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: '本人確認してuserを追加' }),
    ).not.toBeInTheDocument();
  });

  test('surfaces managed-user action errors inside the affected card', () => {
    render(
      <HostManagedUserCard
        {...managedUserProps}
        actionError="userを利用停止できませんでした"
      />,
    );

    const card = screen
      .getByRole('button', { name: '山田 太郎を編集' })
      .closest<HTMLElement>('[data-tna-host-user-id="user-1"]');
    if (!card) {
      throw new Error('managed user card was not rendered');
    }
    expect(within(card).getByRole('alert')).toHaveTextContent(
      'userを利用停止できませんでした',
    );
  });

  test('does not continue a verification attempt after it is closed and reopened', async () => {
    const user = userEvent.setup();
    let resolveReauthentication: ((value: { ok: true }) => void) | null = null;
    const reauthentication = new Promise<{ ok: true }>((resolve) => {
      resolveReauthentication = resolve;
    });
    mockedReauthenticateHost.mockReturnValueOnce(reauthentication);
    const onRevealUserPin = jest.fn();

    render(
      <HostManagedUserCard
        {...managedUserProps}
        onRevealUserPin={onRevealUserPin}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: '山田 太郎のPINを表示' }),
    );
    await user.type(screen.getByLabelText('現在のhost PIN'), '9876');
    await user.click(
      screen.getByRole('button', { name: '本人確認してPINを表示' }),
    );

    await waitFor(() => {
      expect(mockedReauthenticateHost).toHaveBeenCalledWith({ pin: '9876' });
    });

    await user.click(
      screen.getByRole('button', { name: '山田 太郎のPIN表示を閉じる' }),
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: '本人確認してPINを表示' }),
      ).not.toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: '山田 太郎のPINを表示' }),
    );

    if (!resolveReauthentication) {
      throw new Error('reauthentication resolver was not initialized');
    }
    await act(async () => {
      resolveReauthentication?.({ ok: true });
      await reauthentication;
    });

    expect(onRevealUserPin).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByLabelText('現在のhost PIN')).toHaveValue('');
      expect(screen.getByLabelText('現在のhost PIN')).not.toBeDisabled();
    });
  });
});
