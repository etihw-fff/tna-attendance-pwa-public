import { generateSecret, verifySync } from 'otplib';
import { ADMIN_TOTP_DIGITS } from '../../utils/adminTotpContract';

const TOTP_ALGORITHM = 'sha1' as const;
const TOTP_PERIOD_SECONDS = 30;
const TOTP_TOLERANCE_SECONDS = 30;

export const generateAuthenticatorSecret = (): string =>
  generateSecret({ length: 20 });

export const findAuthenticatorTotpTimeStep = (
  secret: string,
  token: string,
  nowMs: number,
): number | null => {
  const result = verifySync({
    strategy: 'totp',
    secret,
    token,
    algorithm: TOTP_ALGORITHM,
    digits: ADMIN_TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    epoch: Math.floor(nowMs / 1000),
    epochTolerance: TOTP_TOLERANCE_SECONDS,
  });
  if (!result.valid || !('timeStep' in result)) return null;
  return result.timeStep;
};
