export const PIN_LENGTH = 4;
export const PIN_PATTERN = new RegExp(`^[0-9]{${PIN_LENGTH}}$`, 'u');

export const isValidPinText = (value: unknown): value is string =>
  typeof value === 'string' && PIN_PATTERN.test(value);
