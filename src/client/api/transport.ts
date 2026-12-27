import { parseCookiePairs } from '../../utils/cookies';
import { beginNetworkActivity } from '../../utils/networkActivity';
import { parseApiResponseObject } from './responseValidation';
import type { ApiObject } from './types';

export const readBrowserCookie = (name: string): string => {
  if (typeof document === 'undefined') return '';
  for (const [key, value] of parseCookiePairs(document.cookie)) {
    if (key === name) return value;
  }
  return '';
};

export const fetchApiObject = async ({
  path,
  method,
  headers,
  body,
  keepalive = false,
}: {
  path: string;
  method: string;
  headers: Record<string, string>;
  body?: unknown;
  keepalive?: boolean;
}): Promise<{ response: Response; payload: ApiObject | null }> => {
  const endNetworkActivity = keepalive ? () => {} : beginNetworkActivity();
  try {
    const response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      keepalive,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let payload: ApiObject | null = null;
    try {
      const parsed: unknown = await response.json();
      payload = parseApiResponseObject(parsed);
    } catch {
      payload = null;
    }
    return { response, payload };
  } finally {
    endNetworkActivity();
  }
};
