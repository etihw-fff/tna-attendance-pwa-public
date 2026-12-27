let pendingCount = 0;
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of listeners) listener();
};

export const getNetworkActivitySnapshot = (): number => pendingCount;

export const subscribeNetworkActivity = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const beginNetworkActivity = (): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  pendingCount += 1;
  notify();

  let done = false;
  return () => {
    if (done) return;
    done = true;
    pendingCount -= 1;
    notify();
  };
};
