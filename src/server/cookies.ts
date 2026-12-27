import { parseCookiePairs } from '../utils/cookies';

type CookieRequest = {
  headers: {
    cookie?: string;
  };
};

export const buildStrictCookieParts = ({
  maxAgeSeconds,
  httpOnly,
}: {
  maxAgeSeconds: number;
  httpOnly?: boolean;
}): string[] => {
  const parts = ['Path=/', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`];
  if (httpOnly) parts.push('HttpOnly');
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  return parts;
};

export const parseCookies = (req: CookieRequest): Record<string, string> =>
  Object.fromEntries(parseCookiePairs(req.headers.cookie ?? ''));
