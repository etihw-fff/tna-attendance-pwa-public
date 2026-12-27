import { ApiError } from '../http';
import { toUnknownRecord } from '../../utils/unknownRecord';
export type SensitiveHostMutation = {
  action: 'host.deactivate' | 'host.pin.update';
  hostId: string | null;
};

export const readAdminHostDeactivate = (value: unknown): boolean => {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') {
    throw new ApiError(
      400,
      'hostの無効化指定が不正です',
      'invalid_host_deactivate',
    );
  }
  return value;
};

export const assertAdminHostDeactivateTarget = (
  deactivate: boolean,
  hostId: string,
): void => {
  if (deactivate && !hostId) {
    throw new ApiError(
      400,
      '利用停止するhostを指定してください',
      'host_deactivate_target_required',
    );
  }
};

export const readAdminCompanySensitiveHostMutations = (
  input: unknown = {},
): SensitiveHostMutation[] => {
  const canonical = toUnknownRecord(input);
  if (Array.isArray(canonical.hosts)) {
    return canonical.hosts.flatMap<SensitiveHostMutation>(
      (host): SensitiveHostMutation[] => {
        const row = toUnknownRecord(host);
        const hostId = String(row.id || '').trim();
        const deactivate = readAdminHostDeactivate(row.deactivate);
        assertAdminHostDeactivateTarget(deactivate, hostId);
        if (deactivate) return [{ action: 'host.deactivate' as const, hostId }];
        if (String(row.pin || '').trim())
          return [
            { action: 'host.pin.update' as const, hostId: hostId || null },
          ];
        return [];
      },
    );
  }
  return [];
};
