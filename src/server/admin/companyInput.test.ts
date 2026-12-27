import { ApiError } from '../http';
import { normalizeUpdateHostInputs } from './companyHosts';
import {
  isDatabaseConstraintConflict,
  toCompanyConstraintConflictError,
} from './companyInput';
import { readAdminCompanySensitiveHostMutations } from './companyMutationInput';

const readApiErrorCode = (callback: () => unknown): string => {
  try {
    callback();
  } catch (error) {
    if (error instanceof ApiError) return error.code;
    throw error;
  }
  throw new Error('Expected ApiError');
};

describe('Admin company mutation input normalization', () => {
  test('requires a target id when a Host deactivation is requested', () => {
    const input = {
      hosts: [
        {
          id: '',
          displayName: '',
          loginName: '',
          pin: '',
          deactivate: true,
        },
      ],
    };

    expect(
      readApiErrorCode(() => readAdminCompanySensitiveHostMutations(input)),
    ).toBe('host_deactivate_target_required');
    expect(readApiErrorCode(() => normalizeUpdateHostInputs(input))).toBe(
      'host_deactivate_target_required',
    );
  });

  test('preserves a valid Host deactivation target id', () => {
    const input = {
      hosts: [
        {
          id: ' host_existing ',
          displayName: 'Host One',
          loginName: 'host-one',
          pin: '',
          deactivate: true,
        },
      ],
    };

    expect(readAdminCompanySensitiveHostMutations(input)).toEqual([
      { action: 'host.deactivate', hostId: 'host_existing' },
    ]);
    expect(normalizeUpdateHostInputs(input)[0]).toMatchObject({
      id: 'host_existing',
      deactivate: true,
    });
  });

  test('still allows an id-less active Host input for the new-Host path', () => {
    expect(
      normalizeUpdateHostInputs({
        hosts: [
          {
            id: '',
            displayName: 'Host Two',
            loginName: 'host-two',
            pin: '1234',
            deactivate: false,
          },
        ],
      }),
    ).toHaveLength(1);
  });
});

describe('Admin company database constraint classification', () => {
  test('classifies only uniqueness conflicts as duplicate-write conflicts', () => {
    expect(
      isDatabaseConstraintConflict(
        new Error('UNIQUE constraint failed: companies.billing_email'),
      ),
    ).toBe(true);
    expect(
      isDatabaseConstraintConflict(
        new Error('SQLITE_CONSTRAINT_PRIMARYKEY: duplicate primary key'),
      ),
    ).toBe(true);
    expect(
      isDatabaseConstraintConflict(
        new Error('CHECK constraint failed: status IN (active, inactive)'),
      ),
    ).toBe(false);
  });

  test.each([
    [
      'UNIQUE constraint failed: companies.billing_email',
      'billing_email_exists',
    ],
    [
      'UNIQUE constraint failed: hosts.company_id, hosts.display_name_key',
      'host_identity_exists',
    ],
    ['UNIQUE constraint failed: login_names.login_key', 'login_name_exists'],
    ['UNIQUE constraint failed: companies.id', 'company_id_exists'],
    [
      'UNIQUE constraint failed: company_databases.db_name',
      'company_write_conflict',
    ],
  ])('maps %s to %s', (message, expectedCode) => {
    expect(toCompanyConstraintConflictError(new Error(message)).code).toBe(
      expectedCode,
    );
  });
});
