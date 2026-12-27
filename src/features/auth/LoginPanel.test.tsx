/** @jest-environment jsdom */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginPanel } from './LoginPanel';

const props = {
  initialLoginName: '',
  initialError: '',
  onSubmit: jest.fn(async () => undefined),
};

test('unavailable passkeys leave the existing PIN form unchanged', () => {
  render(<LoginPanel {...props} />);
  expect(
    screen.queryByRole('button', { name: 'パスキーでログイン' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^ログイン$/u })).toBeEnabled();
});

test('passkey login does not require a user name or PIN', async () => {
  const onPasskeyLogin = jest.fn(async () => undefined);
  render(<LoginPanel {...props} onPasskeyLogin={onPasskeyLogin} />);
  await userEvent.click(
    screen.getByRole('button', { name: 'パスキーでログイン' }),
  );
  await waitFor(() => expect(onPasskeyLogin).toHaveBeenCalledTimes(1));
  expect(props.onSubmit).not.toHaveBeenCalled();
});

test('passkey failure leaves the PIN fallback available', async () => {
  const onPasskeyLogin = jest.fn(async () => {
    throw new Error('本人確認を完了できませんでした');
  });
  render(<LoginPanel {...props} onPasskeyLogin={onPasskeyLogin} />);
  await userEvent.click(
    screen.getByRole('button', { name: 'パスキーでログイン' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '本人確認を完了できませんでした',
  );
  expect(screen.getByRole('button', { name: /^ログイン$/u })).toBeEnabled();
  await userEvent.type(screen.getByLabelText('user名'), 'user01');
  await userEvent.type(screen.getByLabelText('4桁PIN'), '1234');
  await userEvent.click(screen.getByRole('button', { name: /^ログイン$/u }));
  await waitFor(() =>
    expect(props.onSubmit).toHaveBeenCalledWith({
      loginName: 'user01',
      pin: '1234',
    }),
  );
});
