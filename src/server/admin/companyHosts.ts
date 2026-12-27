import { ApiError, hasOwn } from '../http';
import { createId } from '../id';
import { createActiveHostInsertStatement } from '../hostIdentity';
import { hashPin, isValidPin } from '../security/pin';
import {
  assertValidDisplayName,
  assertValidLoginName,
  createDisplayNameKey,
  createLoginKey,
  createLoginNameInsertStatement,
  normalizeDisplayName,
  normalizeLoginName,
} from '../loginNames';
import { toUnknownRecord } from '../../utils/unknownRecord';
import {
  assertAdminHostDeactivateTarget,
  readAdminHostDeactivate,
} from './companyMutationInput';

type InputRecord = Record<string, unknown>;
export type NormalizedHost = {
  id: string;
  displayName: string;
  displayNameKey: string;
  loginName: string;
  loginKey: string;
  pin: string;
  deactivate: boolean;
};

const normalizeHostInput = (host: unknown = {}, index = 0): NormalizedHost => {
  const row = toUnknownRecord(host);
  const id = String(row.id || '').trim();
  const displayName = normalizeDisplayName(
    hasOwn(row, 'displayName')
      ? row.displayName
      : index === 0
        ? 'host'
        : `host ${index + 1}`,
  );
  const loginName = normalizeLoginName(
    hasOwn(row, 'loginName') ? row.loginName : '',
  );
  const deactivate = readAdminHostDeactivate(row.deactivate);
  assertAdminHostDeactivateTarget(deactivate, id);
  return {
    id,
    displayName,
    displayNameKey: createDisplayNameKey(displayName),
    loginName,
    loginKey: createLoginKey(loginName),
    pin: String(hasOwn(row, 'pin') ? row.pin || '' : '').trim(),
    deactivate,
  };
};

export const normalizeCreateHostInputs = (
  input: InputRecord = {},
): NormalizedHost[] => {
  const rawHosts = Array.isArray(input.hosts) ? input.hosts : [];
  return rawHosts
    .map(normalizeHostInput)
    .filter((host) => host.displayName || host.loginName || host.pin);
};

export const normalizeUpdateHostInputs = (
  input: InputRecord = {},
): NormalizedHost[] => {
  if (Array.isArray(input.hosts))
    return input.hosts
      .map(normalizeHostInput)
      .filter(
        (host) =>
          host.id ||
          host.displayName ||
          host.loginName ||
          host.pin ||
          host.deactivate,
      );
  return [];
};

export const assertNoDuplicateHostInputsInRequest = (
  hosts: readonly NormalizedHost[],
): void => {
  const displayNames = new Set();
  const loginNames = new Set();
  for (const host of hosts) {
    if (displayNames.has(host.displayNameKey))
      throw new ApiError(
        409,
        '同じhost表示名が入力されています',
        'duplicate_host_display_name_in_request',
      );
    if (loginNames.has(host.loginKey))
      throw new ApiError(
        409,
        '同じhost user名が入力されています',
        'duplicate_host_login_name_in_request',
      );
    displayNames.add(host.displayNameKey);
    loginNames.add(host.loginKey);
  }
};

export const assertValidHostInput = (
  host: NormalizedHost,
  { requirePin = true }: { requirePin?: boolean } = {},
): void => {
  assertValidDisplayName(host.displayName, { label: 'host表示名' });
  assertValidLoginName(host.loginName);
  if (requirePin && !host.pin)
    throw new ApiError(400, 'host PINを入力してください', 'host_pin_required');
  if (host.pin && !isValidPin(host.pin))
    throw new ApiError(
      400,
      'host PINは4桁で入力してください',
      'invalid_host_pin',
    );
};

const createHostInsertStatements = async ({
  companyId,
  host,
  now,
}: {
  companyId: string;
  host: NormalizedHost;
  now: number;
}) => {
  const hostId = createId('host');
  return [
    createActiveHostInsertStatement({
      hostId,
      companyId,
      displayName: host.displayName,
      displayNameKey: host.displayNameKey,
      loginName: host.loginName,
      pinHash: await hashPin(host.pin),
      now,
    }),
    createLoginNameInsertStatement({
      loginKey: host.loginKey,
      actorType: 'host',
      actorId: hostId,
      companyId,
    }),
  ];
};

export const createHostInsertStatementsForCompany = async ({
  companyId,
  hosts,
  now,
}: {
  companyId: string;
  hosts: NormalizedHost[];
  now: number;
}) =>
  (
    await Promise.all(
      hosts.map((host) => createHostInsertStatements({ companyId, host, now })),
    )
  ).flat();
