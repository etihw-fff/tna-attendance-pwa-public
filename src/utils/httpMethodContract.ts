const SAFE_HTTP_METHODS = ['GET', 'HEAD', 'OPTIONS'] as const;

const SAFE_HTTP_METHOD_SET = new Set<string>(SAFE_HTTP_METHODS);

export const isSafeHttpMethod = (method: string): boolean =>
  SAFE_HTTP_METHOD_SET.has(method.toUpperCase());
