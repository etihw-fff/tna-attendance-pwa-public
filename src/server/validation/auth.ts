import { z } from 'zod';
import { normalizeLoginName } from '../loginNames';
import { PIN_PATTERN } from '../../utils/pinContract';

const fourDigitPinSchema = z.string().regex(PIN_PATTERN);
const loginNameSchema = z
  .string()
  .transform((value) => normalizeLoginName(value))
  .pipe(z.string().min(1));

export const loginRequestBodySchema = z
  .object({
    loginName: loginNameSchema,
    pin: fourDigitPinSchema,
  })
  .strict();

export const pinRequestBodySchema = z
  .object({
    pin: fourDigitPinSchema,
  })
  .strict();
