import { queryOptions } from '@tanstack/react-query';
import { adminRequest, type AdminApiPayload } from '../../../admin/client';
import {
  adminSecurityEventsResponseSchema,
  adminSessionsResponseSchema,
  type AdminSecurityEvent,
  type AdminSecurityEventsResponse,
  type AdminSecuritySession,
  type AdminSessionsResponse,
} from '../../../admin/securityContracts';

type AdminSecuritySnapshot = {
  sessions: AdminSecuritySession[];
  events: AdminSecurityEvent[];
};

const isAdminSessionsResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminSessionsResponse =>
  adminSessionsResponseSchema.safeParse(payload).success;

const isAdminEventsResponse = (
  payload: AdminApiPayload,
): payload is AdminApiPayload & AdminSecurityEventsResponse =>
  adminSecurityEventsResponseSchema.safeParse(payload).success;

export const adminSecurityQueryKey = ['admin', 'security', 'snapshot'] as const;

const fetchAdminSecuritySnapshot = async (): Promise<AdminSecuritySnapshot> => {
  const [sessionPayload, eventPayload] = await Promise.all([
    adminRequest<AdminSessionsResponse>(
      '/api/admin/sessions',
      {},
      isAdminSessionsResponse,
    ),
    adminRequest<AdminSecurityEventsResponse>(
      '/api/admin/security-events',
      {},
      isAdminEventsResponse,
    ),
  ]);

  return {
    sessions: sessionPayload.sessions,
    events: eventPayload.events,
  };
};

export const adminSecurityQueryOptions = () =>
  queryOptions({
    queryKey: adminSecurityQueryKey,
    queryFn: fetchAdminSecuritySnapshot,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
