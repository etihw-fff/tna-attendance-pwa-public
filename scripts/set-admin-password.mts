import './load-env-local.mts';
import { getAdminDb } from '../src/server/db/admin';
import { assertAdminSchemaReady } from '../src/server/db/adminSchema';
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  hashPassword,
} from '../src/server/security/password';
import { runBestEffort } from '../src/server/bestEffort';
import { writeAdminSecurityEvent } from '../src/server/security/securityEvents';
import { revokeAllAdminSessions } from '../src/server/admin/auth';
const readHiddenLine = async (prompt: string): Promise<string> =>
  new Promise<string>((resolve, reject) => {
    process.stdout.write(prompt);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    let value = '';
    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('data', onData);
    };
    const onData = (chunk: string | Buffer) => {
      for (const char of String(chunk)) {
        if (char === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          reject(new Error('cancelled'));
          return;
        }
        if (char === '\r' || char === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    };
    process.stdin.on('data', onData);
  });
if (process.argv.slice(2).length) {
  console.error('Usage: npm run admin:set-password');
  process.exit(1);
}
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error(
    'admin:set-password requires an interactive TTY so the password can be entered without echo.',
  );
  process.exit(1);
}
const password = await readHiddenLine('New admin password: '),
  confirmation = await readHiddenLine('Confirm admin password: ');
if (
  password.length < ADMIN_PASSWORD_MIN_LENGTH ||
  password.length > ADMIN_PASSWORD_MAX_LENGTH
) {
  console.error(
    `Admin password must be ${ADMIN_PASSWORD_MIN_LENGTH}-${ADMIN_PASSWORD_MAX_LENGTH} characters.`,
  );
  process.exit(1);
}
if (password !== confirmation) {
  console.error('Admin password confirmation does not match.');
  process.exit(1);
}
const db = getAdminDb();
await assertAdminSchemaReady(db);
const hash = await hashPassword(password),
  now = Date.now(),
  tx = await db.transaction('write');
let committed = false;
try {
  await tx.execute({
    sql: "INSERT INTO admin_settings(key,value,updated_at) VALUES('admin_password_hash',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at",
    args: [hash, now],
  });
  await revokeAllAdminSessions(tx, { now });
  await writeAdminSecurityEvent(tx, {
    action: 'admin.password.cli_reset',
    outcome: 'success',
  });
  await tx.commit();
  committed = true;
} finally {
  if (!committed) {
    await runBestEffort('admin_password_cli_reset_rollback_failed', () =>
      tx.rollback(),
    );
  }
  tx.close();
}
console.log(
  JSON.stringify(
    { ok: true, storedIn: 'admin_db', revokedAllAdminSessions: true },
    null,
    2,
  ),
);
