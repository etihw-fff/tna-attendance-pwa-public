import { z } from 'zod';
import { ApiError } from '../http';
import type { ApiRequest } from '../http';

type ValidationErrorFactory = (error: z.ZodError) => ApiError;

const defaultValidationError: ValidationErrorFactory = () =>
  new ApiError(400, '入力内容が不正です', 'invalid_request');

export const parseBodyWithSchema = <Schema extends z.ZodType>(
  req: ApiRequest,
  schema: Schema,
  createError: ValidationErrorFactory = defaultValidationError,
): z.output<Schema> => {
  const result = schema.safeParse(req.body === undefined ? {} : req.body);
  if (!result.success) throw createError(result.error);
  return result.data;
};
