import { readVisiblePin } from './users';
import { openUserPin } from '../security/seal';

jest.mock('../security/seal', () => ({
  openUserPin: jest.fn(),
}));

const mockedOpenUserPin = jest.mocked(openUserPin);

describe('readVisiblePin', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  test('returns a decrypted PIN without logging an error', () => {
    mockedOpenUserPin.mockReturnValue('1234');
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      expect(readVisiblePin({ id: 'user-1', pin_sealed: 'sealed' })).toBe(
        '1234',
      );
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  test('logs and hides a PIN when decryption fails', () => {
    mockedOpenUserPin.mockImplementation(() => {
      throw new Error('decrypt failed');
    });
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    try {
      expect(readVisiblePin({ id: 'user-1', pin_sealed: 'sealed' })).toBe('');
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('host_user_pin_open_failed'),
      );
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('decrypt failed'),
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
