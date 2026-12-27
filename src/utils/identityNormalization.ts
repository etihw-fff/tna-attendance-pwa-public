export const COMPANY_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/u;
export const LOGIN_NAME_PATTERN = /^[\p{Letter}\p{Number}_-]+$/u;

export const COMPANY_ID_MAX_LENGTH = 64;
export const COMPANY_NAME_MAX_LENGTH = 80;
export const DISPLAY_NAME_MAX_LENGTH = 40;
export const LOGIN_NAME_MIN_LENGTH = 2;
export const LOGIN_NAME_MAX_LENGTH = 32;

export const normalizeCompanyIdText = (value: string): string =>
  value.normalize('NFKC').trim().toLowerCase();
export const normalizeCompanyNameText = (value: string): string =>
  value.normalize('NFKC').trim();
export const normalizeDisplayNameText = (value: string): string =>
  value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
export const normalizeLoginNameText = (value: string): string =>
  value.normalize('NFKC').trim();
export const createDisplayNameKeyText = (value: string): string =>
  normalizeDisplayNameText(value).toLocaleLowerCase('ja-JP');
export const createLoginNameKeyText = (value: string): string =>
  normalizeLoginNameText(value).toLocaleLowerCase('ja-JP');
