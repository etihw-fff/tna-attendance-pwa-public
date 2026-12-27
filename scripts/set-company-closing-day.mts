import './load-env-local.mts';
import { getManagementDb } from '../src/server/db/management';
import { assertValidCompanyId } from '../src/server/companyInput';
import { normalizeCompanyClosingDay } from '../src/server/companySettingsNormalization';
import { formatClosingDayLabel } from '../src/utils/period';
import { updateCompanySettings } from '../src/server/admin/companies';
import {
  assertCompanyScriptGenerationCurrent,
  createGenerationBoundCompanyDb,
  readCompanyScriptGeneration,
} from './company-script-helpers.mts';

const [companyIdArg, closingDayArg = ''] = process.argv.slice(2);
let companyId = '';
try {
  companyId = assertValidCompanyId(companyIdArg);
} catch {
  companyId = '';
}

if (!companyId || closingDayArg === '') {
  console.error(
    'Usage: node scripts/set-company-closing-day.mts <company-id> <1-30|month-end>',
  );
  process.exit(1);
}

const parseClosingDay = (value: unknown): number | null => {
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'month-end') return null;
  if (!/^\d+$/u.test(normalized)) {
    console.error('closing-day must be 1-30, or "month-end".');
    process.exit(1);
  }
  try {
    return normalizeCompanyClosingDay(normalized);
  } catch {
    console.error(
      'closing-day must be 1-30, or "month-end". Use month-end for monthly closing.',
    );
    process.exit(1);
  }
};

const closingDay = parseClosingDay(closingDayArg);
const db = getManagementDb();
type SettingsUpdate = Awaited<ReturnType<typeof updateCompanySettings>>;
let after: SettingsUpdate['after'] | null = null;
try {
  const companyGenerationId = await readCompanyScriptGeneration(db, companyId);
  const generationBoundDb = createGenerationBoundCompanyDb(db, {
    companyId,
    companyGenerationId,
  });
  ({ after } = await updateCompanySettings(
    generationBoundDb,
    companyId,
    { closingDay },
    { partial: true },
  ));
  await assertCompanyScriptGenerationCurrent(db, {
    companyId,
    companyGenerationId,
  });
} catch (error) {
  console.error(
    error instanceof Error ? error.message : `Company not found: ${companyId}`,
  );
  process.exit(1);
}

if (!after) {
  console.error('締め日更新後の会社情報を取得できませんでした');
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      companyId,
      companyName: after.name,
      closingDay: after.closingDay,
      closingDayLabel: formatClosingDayLabel(after.closingDay),
    },
    null,
    2,
  ),
);
