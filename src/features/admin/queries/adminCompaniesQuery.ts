import { queryOptions } from '@tanstack/react-query';
import { adminRequest } from '../../../admin/client';
import type { AdminApiPayload } from '../../../admin/client';
import {
  adminCompanyDeleteResponseSchema,
  adminCompanyListResponseSchema,
  adminCompanyResponseSchema,
  adminNewCompanyResponseSchema,
} from '../../../admin/companyContracts';
import type {
  AdminCompanyDeleteResponse,
  AdminCompanyListResponse,
  AdminCompanyResponse,
  AdminNewCompanyResponse,
} from '../../../admin/companyContracts';

export const adminCompaniesQueryKey = ['admin', 'companies'] as const;

const isAdminCompanyListResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminCompanyListResponse =>
  adminCompanyListResponseSchema.safeParse(payload).success;

export const isAdminCompanyResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminCompanyResponse =>
  adminCompanyResponseSchema.safeParse(payload).success;

export const isAdminNewCompanyResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminNewCompanyResponse =>
  adminNewCompanyResponseSchema.safeParse(payload).success;

export const isAdminCompanyDeleteResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminCompanyDeleteResponse =>
  adminCompanyDeleteResponseSchema.safeParse(payload).success;

export const adminCompaniesQueryOptions = () =>
  queryOptions({
    queryKey: adminCompaniesQueryKey,
    queryFn: async () => {
      const payload = await adminRequest<AdminCompanyListResponse>(
        '/api/admin/companies',
        {},
        isAdminCompanyListResponse,
      );
      return payload.companies;
    },
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

export const adminCompanyDetailQueryKey = (companyId: string) =>
  [...adminCompaniesQueryKey, 'detail', companyId] as const;

export const adminCompanyDetailQueryOptions = (companyId: string) =>
  queryOptions({
    queryKey: adminCompanyDetailQueryKey(companyId),
    queryFn: async () => {
      const payload = await adminRequest<AdminCompanyResponse>(
        `/api/admin/companies/${encodeURIComponent(companyId)}`,
        {},
        isAdminCompanyResponse,
      );
      return payload.company;
    },
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
