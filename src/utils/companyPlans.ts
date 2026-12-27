export const COMPANY_PLAN_CODES = ['small', 'standard', 'enterprise'] as const;

export type CompanyPlanCode = (typeof COMPANY_PLAN_CODES)[number];

export type CompanyFeatureFlags = {
  closingDayEnabled: boolean;
  timeRoundingEnabled: boolean;
  overtimeEnabled: boolean;
};

export type CompanyPlan = {
  code: CompanyPlanCode;
  label: string;
  userLimit: number | null;
  defaultFeatures: Readonly<CompanyFeatureFlags>;
};

const enabled = Object.freeze({
  closingDayEnabled: true,
  timeRoundingEnabled: true,
  overtimeEnabled: true,
}) satisfies Readonly<CompanyFeatureFlags>;

const COMPANY_PLANS: Readonly<Record<CompanyPlanCode, Readonly<CompanyPlan>>> =
  Object.freeze({
    small: Object.freeze({
      code: 'small',
      label: 'user数10人以下',
      userLimit: 10,
      defaultFeatures: Object.freeze({
        closingDayEnabled: true,
        timeRoundingEnabled: false,
        overtimeEnabled: false,
      }),
    }),
    standard: Object.freeze({
      code: 'standard',
      label: 'user数30人まで',
      userLimit: 30,
      defaultFeatures: enabled,
    }),
    enterprise: Object.freeze({
      code: 'enterprise',
      label: 'user数無制限（要相談）',
      userLimit: null,
      defaultFeatures: enabled,
    }),
  });

export const isCompanyPlanCode = (value: string): value is CompanyPlanCode =>
  COMPANY_PLAN_CODES.some((code) => code === value);

export const getCompanyPlan = (
  planCode: CompanyPlanCode,
): Readonly<CompanyPlan> => COMPANY_PLANS[planCode];

export const getCompanyPlanUserLimit = (
  planCode: CompanyPlanCode,
): number | null => getCompanyPlan(planCode).userLimit;

export const getCompanyPlanFeatureDefaults = (
  planCode: CompanyPlanCode,
): CompanyFeatureFlags => ({
  ...getCompanyPlan(planCode).defaultFeatures,
});

export const listCompanyPlans = (): CompanyPlan[] =>
  Object.values(COMPANY_PLANS).map((plan) => ({ ...plan }));
