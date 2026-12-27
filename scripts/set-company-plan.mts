import './load-env-local.mts';
import { getManagementDb } from '../src/server/db/management';
import { assertValidCompanyId } from '../src/server/companyInput';
import { isCompanyPlanCode, listCompanyPlans } from '../src/utils/companyPlans';
import {
  assertCompanyScriptGenerationCurrent,
  calculateRemainingUserSlots,
  createGenerationBoundCompanyDb,
  readCompanyScriptGeneration,
  readCompanyUsage,
} from './company-script-helpers.mts';
import { updateCompanySettings } from '../src/server/admin/companies';

const [companyIdArg, planArg = ''] = process.argv.slice(2);
let companyId = '';
try {
  companyId = assertValidCompanyId(companyIdArg);
} catch {
  companyId = '';
}

const usage = () => {
  console.error(
    'Usage: node scripts/set-company-plan.mts <company-id> <small|standard|enterprise>',
  );
  console.error('Plans:');
  for (const plan of listCompanyPlans()) {
    console.error(
      `  ${plan.code}: ${plan.label} / userLimit=${plan.userLimit === null ? 'unlimited' : plan.userLimit}`,
    );
  }
};

if (!companyId || !planArg) {
  usage();
  process.exit(1);
}

const planCode = String(planArg).trim().toLowerCase();
if (!isCompanyPlanCode(planCode)) {
  usage();
  process.exit(1);
}

const db = getManagementDb();
type SettingsUpdate = Awaited<ReturnType<typeof updateCompanySettings>>;
let after: SettingsUpdate['after'] | null = null;
let finalActiveUserCount: number | null = null;
try {
  const companyGenerationId = await readCompanyScriptGeneration(db, companyId);
  const generationBoundDb = createGenerationBoundCompanyDb(db, {
    companyId,
    companyGenerationId,
  });
  ({ after } = await updateCompanySettings(
    generationBoundDb,
    companyId,
    { planCode },
    { partial: true },
  ));
  const finalUsageState = await readCompanyUsage(db, companyId);
  if (!finalUsageState)
    throw new Error(`Company not found after plan update: ${companyId}`);
  await assertCompanyScriptGenerationCurrent(db, {
    companyId,
    companyGenerationId,
  });
  finalActiveUserCount = finalUsageState.activeUserCount;
} catch (error) {
  console.error(
    error instanceof Error ? error.message : `Cannot set plan ${planCode}.`,
  );
  process.exit(1);
}

if (!after || finalActiveUserCount === null) {
  console.error('プラン更新後の会社情報を取得できませんでした');
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      companyId,
      companyName: after.name,
      planCode: after.planCode,
      planLabel: after.planLabel,
      userLimit: after.userLimit,
      activeUserCount: finalActiveUserCount,
      remainingUserSlots: calculateRemainingUserSlots(
        after.userLimit,
        finalActiveUserCount,
      ),
    },
    null,
    2,
  ),
);
