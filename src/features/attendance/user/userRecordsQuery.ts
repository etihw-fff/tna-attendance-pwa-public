import { queryOptions } from '@tanstack/react-query';
import { fetchRecords } from '../../../utils/apiClient';

export const userRecordsQueryRootKey = ['user', 'records'] as const;

export const userRecordsQueryKey = (companyId: string, userId: string) =>
  [...userRecordsQueryRootKey, companyId, userId] as const;

export const userRecordsQueryOptions = (companyId: string, userId: string) =>
  queryOptions({
    queryKey: userRecordsQueryKey(companyId, userId),
    queryFn: () => fetchRecords({ companyId, userId }),
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
