type BuildCspInput = {
  nonce: string;
  isDev: boolean;
  upgradeInsecureRequests: boolean;
};

export const buildCsp = ({
  nonce,
  isDev,
  upgradeInsecureRequests,
}: BuildCspInput): string => {
  const styleSources = `'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`} https://fonts.googleapis.com`;

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src ${styleSources}`,
    `style-src-elem ${styleSources}`,
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev || !upgradeInsecureRequests ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
};
