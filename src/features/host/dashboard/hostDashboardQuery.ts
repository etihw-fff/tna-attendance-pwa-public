import { queryOptions } from '@tanstack/react-query';
import { fetchHostDashboard } from '../../../utils/apiClient';

export const hostDashboardQueryRootKey = ['host', 'dashboard'] as const;

export const hostDashboardCompanyQueryKey = (companyId: string) =>
  [...hostDashboardQueryRootKey, companyId] as const;

export const hostDashboardQueryKey = (companyId: string, period: string) =>
  [...hostDashboardCompanyQueryKey(companyId), period] as const;

export const hostDashboardQueryOptions = (companyId: string, period: string) =>
  queryOptions({
    queryKey: hostDashboardQueryKey(companyId, period),
    queryFn: () => fetchHostDashboard({ companyId, period }),
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
