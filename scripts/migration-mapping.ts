export type LegacyAccount = {
  id: string;
  name: string;
  email: string;
  role: string;
  company_id: string | null;
};

export type AuthIdentity = {
  id: string;
  email: string | null;
  email_confirmed_at: string | null;
};

export type MigratedProfile = {
  id: string;
  display_name: string;
  role: 'platform_admin' | 'company_admin' | 'staff';
  company_id: string | null;
};

export type UserMapping = {
  legacy_user_id: string;
  status: 'mapped' | 'rejected';
  reason?: string;
  profile: MigratedProfile | null;
};

export type MappingOptions = {
  companyIds: ReadonlySet<string>;
  approvedPlatformAdminEmail: string;
  explicitlyProvisionedStaffIds: ReadonlySet<string>;
};

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function reject(legacyUserId: string, reason: string): UserMapping {
  return { legacy_user_id: legacyUserId, status: 'rejected', reason, profile: null };
}

export function planUserMappings(
  accounts: LegacyAccount[],
  identities: AuthIdentity[],
  options: MappingOptions,
): UserMapping[] {
  const identitiesByEmail = new Map<string, AuthIdentity[]>();
  for (const identity of identities) {
    const email = identity.email ? normalizeEmail(identity.email) : '';
    if (!email) continue;
    const matches = identitiesByEmail.get(email) ?? [];
    matches.push(identity);
    identitiesByEmail.set(email, matches);
  }

  const approvedAdminEmail = normalizeEmail(options.approvedPlatformAdminEmail);
  const results = accounts.map((account): UserMapping => {
    const email = normalizeEmail(account.email);
    if (!isValidEmail(email)) return reject(account.id, 'invalid_email');
    if (!account.name.trim()) return reject(account.id, 'invalid_display_name');

    const matches = identitiesByEmail.get(email) ?? [];
    if (matches.length === 0) return reject(account.id, 'unmatched_identity');
    if (matches.length > 1) return reject(account.id, 'ambiguous_identity');
    const identity = matches[0]!;
    if (!identity.email_confirmed_at) return reject(account.id, 'identity_unverified');

    let role: MigratedProfile['role'];
    let companyId = account.company_id;
    if (account.role === 'admin') {
      if (!approvedAdminEmail || email !== approvedAdminEmail) {
        return reject(account.id, 'platform_admin_not_approved');
      }
      if (companyId !== null) return reject(account.id, 'platform_admin_has_company');
      role = 'platform_admin';
    } else if (account.role === 'owner') {
      role = 'company_admin';
    } else if (account.role === 'funcionario') {
      if (!options.explicitlyProvisionedStaffIds.has(account.id)) {
        return reject(account.id, 'staff_not_provisioned');
      }
      role = 'staff';
    } else {
      return reject(account.id, 'unsupported_legacy_role');
    }

    if (role !== 'platform_admin' && (!companyId || !options.companyIds.has(companyId))) {
      return reject(account.id, 'company_not_found');
    }

    return {
      legacy_user_id: account.id,
      status: 'mapped',
      profile: {
        id: identity.id,
        display_name: account.name.trim(),
        role,
        company_id: role === 'platform_admin' ? null : companyId,
      },
    };
  });

  const profileIndexes = new Map<string, number[]>();
  results.forEach((result, index) => {
    if (result.profile) {
      const indexes = profileIndexes.get(result.profile.id) ?? [];
      indexes.push(index);
      profileIndexes.set(result.profile.id, indexes);
    }
  });
  for (const indexes of profileIndexes.values()) {
    if (indexes.length < 2) continue;
    for (const index of indexes) {
      results[index] = reject(results[index]!.legacy_user_id, 'duplicate_target_identity');
    }
  }

  return results;
}

export function profileUpsertsFromMappings(mappings: UserMapping[]): MigratedProfile[] {
  return mappings
    .flatMap((mapping) => mapping.profile ? [mapping.profile] : [])
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function buildMigrationReport(input: {
  tableCounts: Record<string, number>;
  mappings: UserMapping[];
  rejectedForeignKeys: number;
  invalidUploadChecksums: number;
  verifiedUploadChecksums?: number;
  missingUploadChecksums?: number;
  profileConflicts?: number;
  companyIdsMissingInTarget?: number;
  companyIdsPreserved?: number;
}) {
  const rejectedRows = input.mappings.reduce<Record<string, number>>((counts, mapping) => {
    if (mapping.status === 'rejected') {
      const reason = mapping.reason ?? 'unknown';
      counts[reason] = (counts[reason] ?? 0) + 1;
    }
    return counts;
  }, {});
  const profileCounts = input.mappings.reduce<Record<string, number>>((counts, mapping) => {
    if (mapping.profile) {
      counts[mapping.profile.role] = (counts[mapping.profile.role] ?? 0) + 1;
    }
    return counts;
  }, {});
  if (input.rejectedForeignKeys > 0) {
    rejectedRows.foreign_key_integrity = input.rejectedForeignKeys;
  }
  if (input.invalidUploadChecksums > 0) {
    rejectedRows.upload_checksum = input.invalidUploadChecksums;
  }
  const profileConflicts = input.profileConflicts ?? 0;
  const companyIdsMissingInTarget = input.companyIdsMissingInTarget ?? 0;
  if (profileConflicts > 0) {
    rejectedRows.existing_profile_conflict = profileConflicts;
  }
  if (companyIdsMissingInTarget > 0) {
    rejectedRows.company_id_missing_target = companyIdsMissingInTarget;
  }

  return {
    table_counts: Object.fromEntries(
      Object.entries(input.tableCounts).sort(([left], [right]) => left.localeCompare(right)),
    ),
    mapped_profiles: input.mappings.filter((mapping) => mapping.status === 'mapped').length,
    profiles_by_role: profileCounts,
    rejected_accounts: input.mappings.filter((mapping) => mapping.status === 'rejected').length,
    rejected_rows: rejectedRows,
    rejected_foreign_keys: input.rejectedForeignKeys,
    profile_conflicts: profileConflicts,
    company_ids_missing_in_target: companyIdsMissingInTarget,
    company_ids_preserved: input.companyIdsPreserved ?? 0,
    verified_upload_checksums: input.verifiedUploadChecksums ?? 0,
    missing_upload_checksums: input.missingUploadChecksums ?? 0,
    invalid_upload_checksums: input.invalidUploadChecksums,
    historical_service_orders_created_by_id: null,
  };
}
