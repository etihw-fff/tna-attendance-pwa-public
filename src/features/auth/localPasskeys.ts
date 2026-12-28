const KEY = 'tna-local-passkeys-v1';
const EVENT = 'tna-local-passkeys-change';

const readIds = (): string[] => {
  if (typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KEY) || '[]');
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string' && !!id)
      : [];
  } catch {
    return [];
  }
};

const writeIds = (ids: string[]): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(ids));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // The PIN fallback remains available when browser storage is unavailable.
  }
};

export const hasLocalPasskey = (): boolean => readIds().length > 0;
export const hasLocalPasskeyForAccount = (ids: string[]): boolean => {
  const localIds = readIds();
  return ids.some((id) => localIds.includes(id));
};
export const rememberLocalPasskey = (id: string): void =>
  writeIds([...new Set([...readIds(), id])]);
export const forgetLocalPasskey = (id: string): void =>
  writeIds(readIds().filter((stored) => stored !== id));
export const subscribeLocalPasskeys = (listener: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => undefined;
  const storage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener('storage', storage);
  };
};
