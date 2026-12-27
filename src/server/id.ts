import { randomBytes, randomUUID } from 'node:crypto';

export const createId = (prefix: string): string =>
  `${prefix}_${randomUUID().replaceAll('-', '')}`;
export const createOpaqueToken = (): string =>
  randomBytes(32).toString('base64url');
