export const formatCompanyUserLimit = (value: number | null): string =>
  value === null ? '∞' : String(value);
