import { z } from 'zod';

export const adminLoginFormSchema = z.object({
  password: z.string().min(1, '管理者パスワードを入力してください'),
  mfaCode: z.string(),
  recoveryCode: z.string(),
});

export type AdminLoginFormValues = z.infer<typeof adminLoginFormSchema>;
