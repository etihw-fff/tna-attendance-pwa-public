import type { Dispatch, SetStateAction } from 'react';
import type {
  HostSession,
  NormalizedCompanyPolicy,
} from '../../client/api/types';

export type HostCompanyPolicyState = Omit<
  NormalizedCompanyPolicy,
  'id' | 'name' | 'userLimit'
>;

export type HostCompanyPolicySetter = Dispatch<
  SetStateAction<HostCompanyPolicyState>
>;
export type HostSessionUpdate = (patch: Partial<HostSession>) => void;
export type AsyncVoidAction = () => void | Promise<void>;

export type HostSettingsSharedProps = {
  companyId: string;
  companyPolicy: HostCompanyPolicyState;
  onSessionUpdate?: HostSessionUpdate;
  onCompanyPolicyChange: HostCompanyPolicySetter;
  cancelDashboardRequests: () => void;
  refreshDashboard: AsyncVoidAction;
};
