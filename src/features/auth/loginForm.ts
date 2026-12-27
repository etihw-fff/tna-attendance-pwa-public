import { z } from 'zod';
import { PIN_LENGTH, PIN_PATTERN } from '../../utils/pinContract';

export const loginFormSchema = z.object({
  loginName: z.string().trim().min(1, 'user名を入力してください'),
  pin: z.string().regex(PIN_PATTERN, `${PIN_LENGTH}桁のPINを入力してください`),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;
