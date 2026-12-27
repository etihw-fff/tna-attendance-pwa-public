export type CookiePair = readonly [key: string, value: string];

const safeDecodeCookiePart = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
};

export const parseCookiePairs = (value: unknown): CookiePair[] => {
  const pairs: CookiePair[] = [];
  for (const part of String(value ?? '').split(';')) {
    const trimmed = part.trim();
    const index = trimmed.indexOf('=');
    if (index < 1) continue;
    const key = safeDecodeCookiePart(trimmed.slice(0, index));
    if (!key) continue;
    pairs.push([key, safeDecodeCookiePart(trimmed.slice(index + 1))]);
  }
  return pairs;
};
