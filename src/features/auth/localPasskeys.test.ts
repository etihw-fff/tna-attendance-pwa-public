/** @jest-environment jsdom */

import {
  forgetLocalPasskey,
  hasLocalPasskey,
  rememberLocalPasskey,
  subscribeLocalPasskeys,
} from './localPasskeys';

beforeEach(() => window.localStorage.clear());

test('only successfully remembered credentials enable the local hint', () => {
  expect(hasLocalPasskey()).toBe(false);
  const listener = jest.fn();
  const unsubscribe = subscribeLocalPasskeys(listener);
  rememberLocalPasskey('first');
  rememberLocalPasskey('second');
  expect(hasLocalPasskey()).toBe(true);
  forgetLocalPasskey('first');
  expect(hasLocalPasskey()).toBe(true);
  forgetLocalPasskey('second');
  expect(hasLocalPasskey()).toBe(false);
  expect(listener).toHaveBeenCalledTimes(4);
  unsubscribe();
});

test('malformed local storage does not enable passkeys', () => {
  window.localStorage.setItem('tna-local-passkeys-v1', '{invalid');
  expect(hasLocalPasskey()).toBe(false);
});
