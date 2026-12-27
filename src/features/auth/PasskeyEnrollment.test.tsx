/** @jest-environment jsdom */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  confirmExistingPasskey,
  fetchAccountPasskeyRegistration,
  registerPasskey,
  revokeOwnPasskeys,
} from '../../client/api/passkey';
import { ClientApiError } from '../../client/api/core';
import { PasskeyEnrollment } from './PasskeyEnrollment';
import { rememberLocalPasskey } from './localPasskeys';

jest.mock('../../client/api/passkey', () => ({
  confirmExistingPasskey: jest.fn(),
  fetchAccountPasskeyRegistration: jest.fn(),
  registerPasskey: jest.fn(),
  revokeOwnPasskeys: jest.fn(),
}));

beforeEach(() => {
  window.localStorage.clear();
  jest.mocked(confirmExistingPasskey).mockResolvedValue(undefined);
  jest.mocked(registerPasskey).mockResolvedValue(undefined);
  jest.mocked(revokeOwnPasskeys).mockResolvedValue(undefined);
});

test('existing credentials can be confirmed but not enrolled again', async () => {
  jest.mocked(fetchAccountPasskeyRegistration).mockResolvedValue(['existing']);
  render(<PasskeyEnrollment />);
  await userEvent.click(
    await screen.findByRole('button', { name: 'この端末で使う' }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent(
    'この端末でのパスキー認証に成功しました。',
  );
  expect(
    screen.queryByRole('button', { name: '登録する' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'パスキーを削除' })).toBeEnabled();
  expect(registerPasskey).not.toHaveBeenCalled();
});

test('a remembered credential is only treated as registered for its account', async () => {
  rememberLocalPasskey('other');
  jest.mocked(fetchAccountPasskeyRegistration).mockResolvedValue([]);
  render(<PasskeyEnrollment />);
  const button = await screen.findByRole('button', { name: '登録する' });
  expect(button).toBeEnabled();
});

test('existing credentials retain their count without additional enrollment', async () => {
  rememberLocalPasskey('existing');
  jest
    .mocked(fetchAccountPasskeyRegistration)
    .mockResolvedValue(['existing', 'legacy']);
  render(<PasskeyEnrollment />);
  expect(await screen.findByText('登録済み（2件）')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '登録する' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'パスキーを削除' })).toBeEnabled();
});

test('new enrollment has an explicit success message and no extra registration', async () => {
  jest.mocked(fetchAccountPasskeyRegistration).mockResolvedValue([]);
  render(<PasskeyEnrollment />);
  const button = await screen.findByRole('button', { name: '登録する' });
  await userEvent.click(button);
  expect(await screen.findByRole('status')).toHaveTextContent(
    'パスキーを登録しました。',
  );
  expect(screen.getByText('登録済み（1件）')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '登録する' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'パスキーを削除' })).toBeEnabled();
  expect(registerPasskey).toHaveBeenCalledTimes(1);
  expect(confirmExistingPasskey).not.toHaveBeenCalled();
});

test('concurrent enrollment refreshes the actual registered state', async () => {
  jest
    .mocked(fetchAccountPasskeyRegistration)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(['existing']);
  jest.mocked(registerPasskey).mockRejectedValueOnce(
    new ClientApiError('登録済み', {
      code: 'passkey_already_registered',
    }),
  );
  render(<PasskeyEnrollment />);
  const button = await screen.findByRole('button', { name: '登録する' });
  await userEvent.click(button);
  const confirm = await screen.findByRole('button', {
    name: 'この端末で使う',
  });
  expect(confirm).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a device duplicate without a server credential is not reported as registered', async () => {
  jest.mocked(fetchAccountPasskeyRegistration).mockResolvedValue([]);
  jest.mocked(registerPasskey).mockRejectedValueOnce(
    new ClientApiError('登録済み', {
      code: 'passkey_already_registered',
    }),
  );
  render(<PasskeyEnrollment />);
  const button = await screen.findByRole('button', { name: '登録する' });
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '端末のパスキーと登録情報が一致しません',
  );
  expect(screen.getByRole('button', { name: '登録する' })).toBeEnabled();
  expect(screen.queryByText('登録済み（1件）')).not.toBeInTheDocument();
});

test('self deletion requires confirmation and permits immediate new registration', async () => {
  rememberLocalPasskey('existing');
  jest.mocked(fetchAccountPasskeyRegistration).mockResolvedValue(['existing']);
  render(<PasskeyEnrollment />);
  await userEvent.click(
    await screen.findByRole('button', { name: 'パスキーを削除' }),
  );
  expect(revokeOwnPasskeys).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
  expect(revokeOwnPasskeys).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'パスキーを削除' }));
  await userEvent.click(screen.getByRole('button', { name: '削除する' }));
  expect(await screen.findByRole('status')).toHaveTextContent(
    'パスキーを削除しました。',
  );
  expect(revokeOwnPasskeys).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('button', { name: '登録する' }));
  expect(await screen.findByRole('status')).toHaveTextContent(
    'パスキーを登録しました。',
  );
});

test('a failed deletion retains the registered state', async () => {
  rememberLocalPasskey('existing');
  jest.mocked(fetchAccountPasskeyRegistration).mockResolvedValue(['existing']);
  jest.mocked(revokeOwnPasskeys).mockRejectedValueOnce(new Error('削除失敗'));
  render(<PasskeyEnrollment />);
  await userEvent.click(
    await screen.findByRole('button', { name: 'パスキーを削除' }),
  );
  await userEvent.click(screen.getByRole('button', { name: '削除する' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('削除失敗');
  expect(screen.getByText('登録済み（1件）')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '登録する' })).toBeNull();
});
