export const ADMIN_TOTP_DIGITS = 6;
export const ADMIN_TOTP_PATTERN = new RegExp(
  `^[0-9]{${ADMIN_TOTP_DIGITS}}$`,
  'u',
);

export const isValidAdminTotpCode = (value: unknown): value is string =>
  typeof value === 'string' && ADMIN_TOTP_PATTERN.test(value);
