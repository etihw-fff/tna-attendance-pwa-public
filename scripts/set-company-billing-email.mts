#!/usr/bin/env node
import './load-env-local.mts';
import { getManagementDb } from '../src/server/db/management';
import { assertValidCompanyId } from '../src/server/companyInput';
import { assertValidBillingEmail } from '../src/server/admin/companyInput';
import { updateCompanyBillingEmail } from '../src/server/admin/companies';
import {
  assertCompanyScriptGenerationCurrent,
  createGenerationBoundCompanyDb,
  readCompanyScriptGeneration,
} from './company-script-helpers.mts';

const [companyIdArg, emailArg] = process.argv.slice(2);
let companyId = '';
try {
  companyId = assertValidCompanyId(companyIdArg);
} catch {
  companyId = '';
}

if (!companyId) {
  console.error(
    'Usage: node scripts/set-company-billing-email.mts <companyId> <email>',
  );
  process.exit(1);
}

let email = '';
try {
  email = assertValidBillingEmail(emailArg, { required: true });
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'メールアドレスが不正です',
  );
  process.exit(1);
}

const db = getManagementDb();
type BillingUpdate = Awaited<ReturnType<typeof updateCompanyBillingEmail>>;
let after: BillingUpdate['after'] | null = null;
try {
  const companyGenerationId = await readCompanyScriptGeneration(db, companyId);
  const generationBoundDb = createGenerationBoundCompanyDb(db, {
    companyId,
    companyGenerationId,
  });
  ({ after } = await updateCompanyBillingEmail(
    generationBoundDb,
    companyId,
    email,
  ));
  await assertCompanyScriptGenerationCurrent(db, {
    companyId,
    companyGenerationId,
  });
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : '契約メールアドレスを更新できませんでした',
  );
  process.exit(1);
}

if (!after) {
  console.error('契約メールアドレス更新後の会社情報を取得できませんでした');
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      companyId,
      companyName: after.name,
      billingEmail: after.billingEmail,
    },
    null,
    2,
  ),
);
