import { z } from 'zod';
import type { ApiObject } from './types';

const simpleSuccessResponseSchema = z.object({ ok: z.literal(true) }).strict();

export const parseApiResponseObject = (value: unknown): ApiObject | null => {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('ok' in value) ||
    typeof value.ok !== 'boolean'
  )
    return null;
  return { ...value, ok: value.ok };
};

export const isSimpleSuccessResponse = (
  value: unknown,
): value is { ok: true } =>
  simpleSuccessResponseSchema.safeParse(value).success;
