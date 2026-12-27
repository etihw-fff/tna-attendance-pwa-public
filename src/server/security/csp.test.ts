import { buildCsp } from './csp';

const directive = (csp: string, name: string): string | undefined =>
  csp.split('; ').find((entry) => entry.startsWith(`${name} `));

describe('Content Security Policy', () => {
  it('allows Next.js development styles without weakening production CSP', () => {
    const development = buildCsp({
      nonce: 'dev-nonce',
      isDev: true,
      upgradeInsecureRequests: true,
    });
    const production = buildCsp({
      nonce: 'prod-nonce',
      isDev: false,
      upgradeInsecureRequests: true,
    });

    expect(directive(development, 'style-src')).toBe(
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    );
    expect(directive(development, 'style-src-elem')).toBe(
      "style-src-elem 'self' 'unsafe-inline' https://fonts.googleapis.com",
    );
    expect(directive(development, 'script-src')).toContain("'unsafe-eval'");
    expect(development).not.toContain('upgrade-insecure-requests');

    expect(directive(production, 'style-src')).toBe(
      "style-src 'self' 'nonce-prod-nonce' https://fonts.googleapis.com",
    );
    expect(directive(production, 'style-src-elem')).toBe(
      "style-src-elem 'self' 'nonce-prod-nonce' https://fonts.googleapis.com",
    );
    expect(directive(production, 'style-src')).not.toContain("'unsafe-inline'");
    expect(directive(production, 'style-src-elem')).not.toContain(
      "'unsafe-inline'",
    );
    expect(directive(production, 'script-src')).not.toContain("'unsafe-eval'");
    expect(production).toContain('upgrade-insecure-requests');
  });
});
