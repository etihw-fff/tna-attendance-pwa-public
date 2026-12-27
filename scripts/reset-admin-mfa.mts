import './load-env-local.mts';
import { getAdminDb } from '../src/server/db/admin';
import { assertAdminSchemaReady } from '../src/server/db/adminSchema';
import { resetAdminMfa } from '../src/server/admin/mfa';
import { runBestEffort } from '../src/server/bestEffort';
import { writeAdminSecurityEvent } from '../src/server/security/securityEvents';
if (process.argv.slice(2).length) {
  console.error('Usage: npm run admin:reset-mfa');
  process.exit(1);
}
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error('admin:reset-mfa requires an interactive TTY.');
  process.exit(1);
}
process.stdout.write(
  'Reset Admin MFA and revoke all Admin sessions? Type RESET: ',
);
const answer = await new Promise((r) => {
  process.stdin.setEncoding('utf8');
  process.stdin.once('data', (x) => r(String(x).trim()));
});
if (answer !== 'RESET') {
  console.error('Cancelled.');
  process.exit(1);
}
const db = getAdminDb();
await assertAdminSchemaReady(db);
const tx = await db.transaction('write');
let committed = false;
try {
  await resetAdminMfa(tx);
  await writeAdminSecurityEvent(tx, {
    action: 'admin.mfa.cli_reset',
    outcome: 'success',
  });
  await tx.commit();
  committed = true;
} finally {
  if (!committed) {
    await runBestEffort('admin_mfa_cli_reset_rollback_failed', () =>
      tx.rollback(),
    );
  }
  tx.close();
}
console.log(
  JSON.stringify(
    { ok: true, mfaReset: true, revokedAllAdminSessions: true },
    null,
    2,
  ),
);
