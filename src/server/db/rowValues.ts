const invariantViolation = (field: string, expected: string): never => {
  throw new Error(
    `Database row invariant violation: ${field} must be ${expected}`,
  );
};

const readRequiredDbString = (value: unknown, field: string): string => {
  if (typeof value === 'string') return value;
  return invariantViolation(field, 'a string');
};

export const readRequiredDbNonEmptyString = (
  value: unknown,
  field: string,
): string => {
  const text = readRequiredDbString(value, field);
  if (!text.trim()) invariantViolation(field, 'a non-empty string');
  return text;
};

export const readNullableDbString = (
  value: unknown,
  field: string,
): string | null => {
  if (value === null) return null;
  if (typeof value === 'string') return value;
  return invariantViolation(field, 'a string or null');
};

export const readRequiredDbInteger = (
  value: unknown,
  field: string,
): number => {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (typeof value === 'bigint') {
    const number = Number(value);
    if (Number.isSafeInteger(number)) return number;
  }
  return invariantViolation(field, 'a safe integer');
};

export const readNullableDbInteger = (
  value: unknown,
  field: string,
): number | null => {
  if (value === null) return null;
  return readRequiredDbInteger(value, field);
};

export const readRequiredDbBoolean = (
  value: unknown,
  field: string,
): boolean => {
  const integer = readRequiredDbInteger(value, field);
  if (integer !== 0 && integer !== 1) invariantViolation(field, '0 or 1');
  return integer === 1;
};

export const readRequiredDbEnum = <T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T => {
  const text = readRequiredDbString(value, field);
  const matched = allowed.find((candidate) => candidate === text);
  if (matched === undefined)
    return invariantViolation(field, `one of: ${allowed.join(', ')}`);
  return matched;
};

export const readNullableDbEnum = <T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T | null => {
  if (value === null) return null;
  return readRequiredDbEnum(value, field, allowed);
};
