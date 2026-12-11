import { describe, expect, it } from 'vitest';
import {
  buildMigrationReport,
  profileUpsertsFromMappings,
  planUserMappings,
  type AuthIdentity,
  type LegacyAccount,
} from '../../scripts/migration-mapping';

const accounts: LegacyAccount[] = [
  {
    id: 'legacy-owner',
    name: 'Owner',
    email: 'OWNER@EXAMPLE.TEST ',
    role: 'owner',
    company_id: 'company-a',
  },
  {
    id: 'legacy-admin',
    name: 'Platform Admin',
    email: 'admin@example.test',
    role: 'admin',
    company_id: null,
  },
  {
    id: 'legacy-staff',
    name: 'Staff',
    email: 'staff@example.test',
    role: 'funcionario',
    company_id: 'company-a',
  },
];

const identities: AuthIdentity[] = [
  {
    id: 'auth-owner',
    email: 'owner@example.test',
    email_confirmed_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'auth-admin',
    email: 'admin@example.test',
    email_confirmed_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'auth-staff',
    email: 'staff@example.test',
    email_confirmed_at: '2026-01-01T00:00:00.000Z',
  },
];

const options = {
  companyIds: new Set(['company-a']),
  approvedPlatformAdminEmail: 'ADMIN@example.test ',
  explicitlyProvisionedStaffIds: new Set(['legacy-staff']),
};

describe('mapeamento seguro de usuários legados', () => {
  it('matches verified identities by trimmed, case-normalized email', () => {
    const [owner] = planUserMappings([accounts[0]!], identities, options);

    expect(owner).toMatchObject({
      legacy_user_id: 'legacy-owner',
      status: 'mapped',
      profile: {
        id: 'auth-owner',
        display_name: 'Owner',
        role: 'company_admin',
        company_id: 'company-a',
      },
    });
  });

  it('rejects unmatched and ambiguous identity mappings', () => {
    const results = planUserMappings(
      [
        { ...accounts[0]!, email: 'missing@example.test' },
        accounts[0]!,
      ],
      [
        ...identities,
        {
          id: 'auth-owner-duplicate',
          email: 'owner@example.test',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      options,
    );

    expect(results.map(({ status, reason }) => [status, reason])).toEqual([
      ['rejected', 'unmatched_identity'],
      ['rejected', 'ambiguous_identity'],
    ]);
  });

  it('grants platform_admin only to the approved verified identity', () => {
    const [approved, forged] = planUserMappings(
      [
        accounts[1]!,
        { ...accounts[1]!, id: 'legacy-forged', email: 'other@example.test' },
      ],
      [
        ...identities,
        {
          id: 'auth-other',
          email: 'other@example.test',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      options,
    );

    expect(approved?.profile).toMatchObject({
      id: 'auth-admin',
      role: 'platform_admin',
      company_id: null,
    });
    expect(forged).toMatchObject({
      status: 'rejected',
      reason: 'platform_admin_not_approved',
    });
  });

  it('requires explicit employee provisioning before assigning staff', () => {
    const [notProvisioned] = planUserMappings([accounts[2]!], identities, {
      ...options,
      explicitlyProvisionedStaffIds: new Set(),
    });
    const [provisioned] = planUserMappings([accounts[2]!], identities, options);

    expect(notProvisioned).toMatchObject({
      status: 'rejected',
      reason: 'staff_not_provisioned',
    });
    expect(provisioned?.profile).toMatchObject({
      id: 'auth-staff',
      role: 'staff',
      company_id: 'company-a',
    });
  });

  it('rejects blank names and unsupported legacy roles', () => {
    const results = planUserMappings(
      [
        { ...accounts[0]!, name: '   ' },
        { ...accounts[0]!, id: 'legacy-unknown-role', email: 'unknown@example.test', role: 'guest' },
      ],
      [
        identities[0]!,
        {
          id: 'auth-unknown-role',
          email: 'unknown@example.test',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      options,
    );

    expect(results.map(({ status, reason }) => [status, reason])).toEqual([
      ['rejected', 'invalid_display_name'],
      ['rejected', 'unsupported_legacy_role'],
    ]);
  });

  it('rejects unverified identities, missing companies, and duplicate target identities', () => {
    const results = planUserMappings(
      [
        accounts[0]!,
        { ...accounts[0]!, id: 'legacy-owner-duplicate' },
        { ...accounts[0]!, id: 'legacy-unverified', email: 'unverified@example.test' },
        {
          ...accounts[0]!,
          id: 'legacy-other-company',
          email: 'missing-company@example.test',
          company_id: 'missing-company',
        },
      ],
      [
        identities[0]!,
        {
          id: 'auth-unverified',
          email: 'unverified@example.test',
          email_confirmed_at: null,
        },
        {
          id: 'auth-missing-company',
          email: 'missing-company@example.test',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      options,
    );

    expect(results.map(({ status, reason }) => [status, reason])).toEqual([
      ['rejected', 'duplicate_target_identity'],
      ['rejected', 'duplicate_target_identity'],
      ['rejected', 'identity_unverified'],
      ['rejected', 'company_not_found'],
    ]);
  });

  it('is deterministic across reruns and leaves historical order authorship null', () => {
    const first = planUserMappings(accounts, identities, options);
    const second = planUserMappings(accounts, identities, options);
    const report = buildMigrationReport({
      tableCounts: { Company: 1, User: 3, ServiceOrder: 12, Upload: 2 },
      mappings: first,
      rejectedForeignKeys: 0,
      invalidUploadChecksums: 0,
      verifiedUploadChecksums: 2,
      missingUploadChecksums: 1,
      companyIdsMissingInTarget: 0,
      companyIdsPreserved: 1,
    });

    expect(second).toEqual(first);
    expect(profileUpsertsFromMappings(second)).toEqual(profileUpsertsFromMappings(first));
    expect(report).toMatchObject({
      table_counts: { Company: 1, User: 3, ServiceOrder: 12, Upload: 2 },
      mapped_profiles: 3,
      rejected_accounts: 0,
      historical_service_orders_created_by_id: null,
      rejected_foreign_keys: 0,
      verified_upload_checksums: 2,
      missing_upload_checksums: 1,
      invalid_upload_checksums: 0,
      company_ids_missing_in_target: 0,
      company_ids_preserved: 1,
    });
  });
});
