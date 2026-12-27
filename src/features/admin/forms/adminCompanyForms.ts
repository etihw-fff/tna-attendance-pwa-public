import type {
  AdminCompanyDetail,
  AdminCompanyEditForm,
  AdminHostFormRow,
  AdminNewCompanyForm,
} from '../../../admin/companyTypes';
import {
  createAdminHostRow,
  mapAdminCompanyHostsToForm,
} from '../../../admin/HostSettingsFields';
import { getCompanyPlanFeatureDefaults } from '../../../utils/companyPlans';

export {
  adminCompanyEditFormSchema,
  adminNewCompanyFormSchema,
} from '../../../admin/companyTypes';

const createInitialAdminCompanySettings = () => {
  const planCode = 'small' as const;
  const defaults = getCompanyPlanFeatureDefaults(planCode);
  return {
    planCode,
    closingDayEnabled: defaults.closingDayEnabled,
    timeRoundingEnabled: defaults.timeRoundingEnabled,
    overtimeFeatureEnabled: defaults.overtimeEnabled,
  };
};

export const createInitialAdminNewCompanyForm = (): AdminNewCompanyForm => ({
  companyId: '',
  name: '',
  hosts: [createAdminHostRow([])],
  ...createInitialAdminCompanySettings(),
});

export const createInitialAdminCompanyEditForm = (): AdminCompanyEditForm => ({
  name: '',
  hosts: [],
  ...createInitialAdminCompanySettings(),
});

export const mapAdminCompanyToEditForm = (
  company: AdminCompanyDetail,
): AdminCompanyEditForm => ({
  name: company.name,
  planCode: company.planCode,
  closingDayEnabled: company.closingDayEnabled,
  timeRoundingEnabled: company.timeRoundingEnabled,
  overtimeFeatureEnabled: company.overtimeFeatureEnabled,
  hosts: mapAdminCompanyHostsToForm(company.hosts),
});

export const updateAdminHostFormRow = <K extends keyof AdminHostFormRow>(
  hosts: readonly AdminHostFormRow[],
  index: number,
  field: K,
  value: AdminHostFormRow[K],
): AdminHostFormRow[] =>
  hosts.map((host, itemIndex) =>
    itemIndex === index ? { ...host, [field]: value } : host,
  );

export const appendAdminHostFormRow = (
  hosts: readonly AdminHostFormRow[],
): AdminHostFormRow[] => [...hosts, createAdminHostRow(hosts)];

export const removeAdminHostFormRow = (
  hosts: readonly AdminHostFormRow[],
  index: number,
): AdminHostFormRow[] => hosts.filter((_, itemIndex) => itemIndex !== index);
