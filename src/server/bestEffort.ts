type BestEffortDetails = Record<string, unknown>;

const serializeBestEffortError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const logBestEffortFailure = (
  event: string,
  error: unknown,
  details: BestEffortDetails = {},
): void => {
  console.error(
    JSON.stringify({
      event,
      ...details,
      error: serializeBestEffortError(error),
    }),
  );
};

export const runBestEffort = async (
  event: string,
  action: () => Promise<unknown>,
  details: BestEffortDetails = {},
): Promise<void> => {
  try {
    await action();
  } catch (error) {
    logBestEffortFailure(event, error, details);
  }
};
