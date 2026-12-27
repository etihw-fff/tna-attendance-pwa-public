/** @jest-environment jsdom */

import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PasskeyHeader } from './PasskeyHeader';
import { usePasskeyAvailability } from './usePasskeyAvailability';

jest.mock('./usePasskeyAvailability', () => ({
  usePasskeyAvailability: jest.fn(),
}));

jest.mock('./PasskeyEnrollment', () => ({
  PasskeyEnrollment: () => <p>登録画面</p>,
}));

jest.mock('../../components/HostBottomSheet', () => ({
  HostBottomSheet: ({
    open,
    children,
  }: {
    open: boolean;
    children: ReactNode;
  }) => (open ? <div role="dialog">{children}</div> : null),
}));

test('passkey action is placed after settings and before logout', async () => {
  jest.mocked(usePasskeyAvailability).mockReturnValue(true);
  render(
    <PasskeyHeader
      title="host"
      subtitle="Example"
      onLogout={jest.fn()}
      action={<button type="button">設定</button>}
    />,
  );
  expect(
    screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') || button.textContent),
  ).toEqual(['設定', 'パスキー', 'ログアウト']);
  await userEvent.click(screen.getByRole('button', { name: 'パスキー' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('登録画面');
});

test('unsupported devices retain the usual header', () => {
  jest.mocked(usePasskeyAvailability).mockReturnValue(false);
  render(
    <PasskeyHeader title="User" subtitle="Example" onLogout={jest.fn()} />,
  );
  expect(screen.queryByRole('button', { name: 'パスキー' })).toBeNull();
  expect(screen.getByRole('button', { name: 'ログアウト' })).toBeEnabled();
});
