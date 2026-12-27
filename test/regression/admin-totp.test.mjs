import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tsImport } from 'tsx/esm/api';

const { findAuthenticatorTotpTimeStep } = await tsImport(
  '../../src/server/security/totp.ts',
  import.meta.url,
);

// RFC 6238 Appendix B / RFC 4226 Appendix D public test vector (not a credential).
const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // gitleaks:allow

test('Admin TOTP verifies RFC vector and rejects invalid or expired codes', () => {
  assert.equal(findAuthenticatorTotpTimeStep(secret, '287082', 59_000), 1);
  assert.equal(findAuthenticatorTotpTimeStep(secret, '000000', 59_000), null);
  assert.equal(findAuthenticatorTotpTimeStep(secret, '287082', 120_000), null);
});
