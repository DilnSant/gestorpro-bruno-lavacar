import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildMigrationReport,
  planUserMappings,
  profileUpsertsFromMappings,
  type AuthIdentity,
  type LegacyAccount,
  type UserMapping,
} from './migration-mapping.ts';

type Delegate<T> = {
  count: (query?: unknown) => Promise<number>;
  findMany: (query?: unknown) => Promise<T[]>;
};

type LegacyCompany = { id: string };
type LegacyUpload = {
  data: Uint8Array;
  size_bytes: number;
  checksum_sha256: string | null;
};
type ForeignKeyCheck = { check_name: string; rejected_count: number | bigint };
type LegacyPrisma = {
  user: Delegate<LegacyAccount>;
  company: Delegate<LegacyCompany>;
  client: Delegate<never>;
  vehicle: Delegate<never>;
  catalogItem: Delegate<never>;
  teamMember: Delegate<never>;
  serviceOrder: Delegate<never>;
  serviceOrderItem: Delegate<never>;
  quote: Delegate<never>;
  quoteItem: Delegate<never>;
  note: Delegate<never>;
  upload: Delegate<LegacyUpload>;
  serviceOrderResponsible: Delegate<never>;
  $queryRawUnsafe: (query: string) => Promise<unknown>;
  $disconnect: () => Promise<void>;
};

type SupabaseLike = {
  auth: {
    admin: {
      listUsers: (params: { page: number; perPage: number }) => Promise<{
        data: { users: Array<{
          id: string;
          email?: string;
          email_confirmed_at?: string;
        }> } | null;
        error: { code?: string } | null;
      }>;
    };
  };
  from: (table: string) => {
    select: (columns: string) => {
      range: (from: number, to: number) => Promise<{
        data: unknown[] | null;
        error: { code?: string } | null;
      }>;
      in: (column: string, values: string[]) => Promise<{
        data: unknown[] | null;
        error: { code?: string } | null;
      }>;
    };
    upsert: (
      rows: unknown[],
      options: { onConflict: string },
    ) => Promise<{ error: { code?: string } | null }>;
  };
};

const BATCH_SIZE_MAX = 200;
const AUTH_PAGE_SIZE = 1000;

class MigrationError extends Error {}

const TABLES = [
  ['Company', 'company'],
  ['User', 'user'],
  ['Client', 'client'],
  ['Vehicle', 'vehicle'],
  ['CatalogItem', 'catalogItem'],
  ['TeamMember', 'teamMember'],
  ['ServiceOrder', 'serviceOrder'],
  ['ServiceOrderItem', 'serviceOrderItem'],
  ['Quote', 'quote'],
  ['QuoteItem', 'quoteItem'],
  ['Note', 'note'],
  ['Upload', 'upload'],
  ['ServiceOrderResponsible', 'serviceOrderResponsible'],
] as const;

const FOREIGN_KEY_AUDIT_SQL = `
  SELECT 'User.company_id' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."User" user_row
  LEFT JOIN public."Company" co ON co.id = user_row.company_id
  WHERE user_row.company_id IS NOT NULL AND co.id IS NULL
  UNION ALL
  SELECT 'Client.company_id' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."Client" c LEFT JOIN public."Company" co ON co.id = c.company_id
  WHERE co.id IS NULL
  UNION ALL
  SELECT 'Vehicle.company_id/client_id' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."Vehicle" v
  LEFT JOIN public."Company" co ON co.id = v.company_id
  LEFT JOIN public."Client" c ON c.id = v.client_id AND c.company_id = v.company_id
  WHERE co.id IS NULL OR c.id IS NULL
  UNION ALL
  SELECT 'CatalogItem.company_id' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."CatalogItem" item LEFT JOIN public."Company" co ON co.id = item.company_id
  WHERE co.id IS NULL
  UNION ALL
  SELECT 'TeamMember.company_id' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."TeamMember" member LEFT JOIN public."Company" co ON co.id = member.company_id
  WHERE co.id IS NULL
  UNION ALL
  SELECT 'Upload.company_id' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."Upload" upload LEFT JOIN public."Company" co ON co.id = upload.company_id
  WHERE co.id IS NULL
  UNION ALL
  SELECT 'ServiceOrder.company/client/vehicle' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."ServiceOrder" order_row
  LEFT JOIN public."Company" co ON co.id = order_row.company_id
  LEFT JOIN public."Client" c ON c.id = order_row.client_id AND c.company_id = order_row.company_id
  LEFT JOIN public."Vehicle" v ON v.id = order_row.vehicle_id AND v.company_id = order_row.company_id
  WHERE co.id IS NULL OR c.id IS NULL OR v.id IS NULL
  UNION ALL
  SELECT 'ServiceOrderItem.order/company' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."ServiceOrderItem" item
  LEFT JOIN public."ServiceOrder" order_row
    ON order_row.id = item.service_order_id AND order_row.company_id = item.company_id
  WHERE order_row.id IS NULL
  UNION ALL
  SELECT 'Quote.company/client/vehicle' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."Quote" quote
  LEFT JOIN public."Company" co ON co.id = quote.company_id
  LEFT JOIN public."Client" c ON c.id = quote.client_id AND c.company_id = quote.company_id
  LEFT JOIN public."Vehicle" v ON v.id = quote.vehicle_id AND v.company_id = quote.company_id
  WHERE co.id IS NULL OR c.id IS NULL OR v.id IS NULL
  UNION ALL
  SELECT 'QuoteItem.quote/company' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."QuoteItem" item
  LEFT JOIN public."Quote" quote
    ON quote.id = item.quote_id AND quote.company_id = item.company_id
  WHERE quote.id IS NULL
  UNION ALL
  SELECT 'Note.company/related_id' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."Note" note
  LEFT JOIN public."Company" co ON co.id = note.company_id
  WHERE co.id IS NULL OR (
    note.related_id IS NOT NULL AND (
      (note.type = 'client' AND NOT EXISTS (
        SELECT 1 FROM public."Client" c
        WHERE c.id = note.related_id AND c.company_id = note.company_id
      ))
      OR (note.type = 'vehicle' AND NOT EXISTS (
        SELECT 1 FROM public."Vehicle" v
        WHERE v.id = note.related_id AND v.company_id = note.company_id
      ))
      OR (note.type = 'service_order' AND NOT EXISTS (
        SELECT 1 FROM public."ServiceOrder" order_row
        WHERE order_row.id = note.related_id AND order_row.company_id = note.company_id
      ))
      OR note.type NOT IN ('general', 'client', 'vehicle', 'service_order')
    )
  )
  UNION ALL
  SELECT 'ServiceOrderResponsible.order/team/company' AS check_name, COUNT(*)::bigint AS rejected_count
  FROM public."ServiceOrderResponsible" link
  LEFT JOIN public."ServiceOrder" order_row ON order_row.id = link.service_order_id
  LEFT JOIN public."TeamMember" member
    ON member.id = link.team_member_id AND member.company_id = order_row.company_id
  WHERE order_row.id IS NULL OR member.id IS NULL
`;

function requiredEnvironment(name: string) {
  const value = process.env[name];
  if (!value) throw new MigrationError(`Missing required environment variable: ${name}`);
  return value;
}

function readSecretKey() {
  const direct = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (direct) return direct;
  const serialized = process.env.SUPABASE_SECRET_KEYS;
  if (serialized) {
    let keys: { default?: unknown };
    try {
      keys = JSON.parse(serialized) as { default?: unknown };
    } catch {
      throw new MigrationError('SUPABASE_SECRET_KEYS must contain valid JSON.');
    }
    if (typeof keys.default === 'string' && keys.default) return keys.default;
  }
  throw new MigrationError('Missing a server-side Supabase secret key.');
}

function readOptions() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) return { help: true as const };
  if (args.some((argument) => argument !== '--apply' && !argument.startsWith('--batch-size='))) {
    throw new MigrationError('Unsupported command-line option.');
  }
  const batchArgument = args.find((argument) => argument.startsWith('--batch-size='));
  const batchSize = batchArgument ? Number(batchArgument.slice('--batch-size='.length)) : 50;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > BATCH_SIZE_MAX) {
    throw new MigrationError(`Batch size must be an integer between 1 and ${BATCH_SIZE_MAX}.`);
  }
  const apply = args.includes('--apply');
  if (
    apply
    && (
      process.env.MIGRATION_ENVIRONMENT !== 'sanitized'
      || process.env.MIGRATION_BACKUP_VERIFIED !== 'true'
    )
  ) {
    throw new MigrationError('--apply is limited to a sanitized target with a verified backup.');
  }
  return { help: false as const, apply, batchSize };
}

function sha256(data: Uint8Array) {
  return createHash('sha256').update(data).digest('hex');
}

async function listAuthIdentities(supabase: SupabaseLike): Promise<AuthIdentity[]> {
  const identities: AuthIdentity[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: AUTH_PAGE_SIZE,
    });
    if (error || !data) {
      throw new MigrationError(`Could not list Auth identities (${error?.code ?? 'unknown'}).`);
    }
    identities.push(...data.users.map((user) => ({
      id: user.id,
      email: user.email ?? null,
      email_confirmed_at: user.email_confirmed_at ?? null,
    })));
    if (data.users.length < AUTH_PAGE_SIZE) return identities;
  }
}

async function listTargetCompanyIds(supabase: SupabaseLike): Promise<Set<string>> {
  const ids = new Set<string>();
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('Company').select('id').range(
      offset,
      offset + pageSize - 1,
    );
    if (error || !data) {
      throw new MigrationError(`Could not read target companies (${error?.code ?? 'unknown'}).`);
    }
    for (const row of data as Array<{ id: string }>) ids.add(row.id);
    if (data.length < pageSize) return ids;
  }
}

async function readExistingProfiles(
  supabase: SupabaseLike,
  mappings: UserMapping[],
  batchSize: number,
) {
  const ids = profileUpsertsFromMappings(mappings).map((profile) => profile.id);
  const existing = new Map<string, { role: string; company_id: string | null }>();
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    const batch = ids.slice(offset, offset + batchSize);
    const { data, error } = await supabase
      .from('profiles')
      .select('id,role,company_id')
      .in('id', batch);
    if (error || !data) {
      throw new MigrationError(`Could not read target profiles (${error?.code ?? 'unknown'}).`);
    }
    for (const row of data as Array<{ id: string; role: string; company_id: string | null }>) {
      existing.set(row.id, { role: row.role, company_id: row.company_id });
    }
  }
  return existing;
}

async function verifyUploadChecksums(prisma: LegacyPrisma, batchSize: number) {
  const count = await prisma.upload.count({ where: { deleted_at: null } });
  let verified = 0;
  let missing = 0;
  let invalid = 0;
  for (let offset = 0; offset < count; offset += batchSize) {
    const rows = await prisma.upload.findMany({
      where: { deleted_at: null },
      select: { data: true, size_bytes: true, checksum_sha256: true },
      orderBy: { id: 'asc' },
      skip: offset,
      take: batchSize,
    });
    for (const row of rows) {
      if (!row.checksum_sha256) {
        missing += 1;
        continue;
      }
      const digest = sha256(row.data);
      if (digest !== row.checksum_sha256 || row.data.byteLength !== row.size_bytes) {
        invalid += 1;
      } else {
        verified += 1;
      }
    }
  }
  return { verified, missing, invalid };
}

async function run() {
  const options = readOptions();
  if (options.help) {
    console.log('Usage: node --experimental-strip-types scripts/migrate-users-to-supabase-auth.ts [--batch-size=1..200] [--apply]');
    console.log('Default mode is dry-run. --apply requires a sanitized target and verified backup.');
    return;
  }

  const legacyDatabaseUrl = requiredEnvironment('LEGACY_DATABASE_URL');
  process.env.DATABASE_URL = legacyDatabaseUrl;
  const supabaseUrl = requiredEnvironment('SUPABASE_URL');
  const approvedPlatformAdminEmail = requiredEnvironment('APPROVED_PLATFORM_ADMIN_EMAIL');
  const explicitlyProvisionedStaffIds = new Set(
    (process.env.APPROVED_STAFF_LEGACY_USER_IDS ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );
  const secretKey = readSecretKey();
  const backendRequire = createRequire(new URL('../backend/package.json', import.meta.url));
  const frontendRequire = createRequire(new URL('../frontend/package.json', import.meta.url));
  const prismaModule = backendRequire('@prisma/client') as {
    PrismaClient: new (options: unknown) => LegacyPrisma;
  };
  const supabaseModule = frontendRequire('@supabase/supabase-js') as {
    createClient: (url: string, key: string, options: unknown) => SupabaseLike;
  };
  const prisma = new prismaModule.PrismaClient({
    datasources: { db: { url: legacyDatabaseUrl } },
  });
  const supabase = supabaseModule.createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const [tableCounts, legacyUsers, legacyCompanies, authUsers, targetCompanyIds] = await Promise.all([
      Promise.all(TABLES.map(async ([name, delegate]) => [
        name,
        await prisma[delegate].count(),
      ] as const)).then(Object.fromEntries),
      prisma.user.findMany({
        select: { id: true, name: true, email: true, role: true, company_id: true },
        orderBy: { id: 'asc' },
      }),
      prisma.company.findMany({ select: { id: true }, orderBy: { id: 'asc' } }),
      listAuthIdentities(supabase),
      listTargetCompanyIds(supabase),
    ]);

    const mappings = planUserMappings(legacyUsers, authUsers, {
      companyIds: targetCompanyIds,
      approvedPlatformAdminEmail,
      explicitlyProvisionedStaffIds,
    });
    const companyIdsMissingInTarget = legacyCompanies
      .filter((company) => !targetCompanyIds.has(company.id)).length;
    const existingProfiles = await readExistingProfiles(supabase, mappings, options.batchSize);
    const conflicts = new Set<string>();
    for (const mapping of mappings) {
      const profile = mapping.profile;
      const current = profile ? existingProfiles.get(profile.id) : undefined;
      if (
        profile
        && current
        && (current.role !== profile.role || current.company_id !== profile.company_id)
      ) {
        conflicts.add(profile.id);
      }
    }
    const verifiedMappings = mappings.map((mapping) => (
      mapping.profile && conflicts.has(mapping.profile.id)
        ? {
            legacy_user_id: mapping.legacy_user_id,
            status: 'rejected' as const,
            reason: 'existing_profile_conflict',
            profile: null,
          }
        : mapping
    ));

    const [foreignKeyRows, uploadChecksums] = await Promise.all([
      prisma.$queryRawUnsafe(FOREIGN_KEY_AUDIT_SQL).then(
        (rows) => rows as ForeignKeyCheck[],
      ),
      verifyUploadChecksums(prisma, options.batchSize),
    ]);
    const foreignKeyChecks = foreignKeyRows.map((row) => ({
      check: row.check_name,
      rejected: Number(row.rejected_count),
    }));
    const rejectedForeignKeys = foreignKeyChecks.reduce((sum, check) => sum + check.rejected, 0);
    const report = {
      mode: options.apply ? 'apply' : 'dry_run',
      ...buildMigrationReport({
        tableCounts,
        mappings: verifiedMappings,
        rejectedForeignKeys,
        invalidUploadChecksums: uploadChecksums.invalid,
        verifiedUploadChecksums: uploadChecksums.verified,
        missingUploadChecksums: uploadChecksums.missing,
        profileConflicts: conflicts.size,
        companyIdsMissingInTarget,
        companyIdsPreserved: legacyCompanies.length - companyIdsMissingInTarget,
      }),
      foreign_key_checks: foreignKeyChecks,
    };

    console.log(JSON.stringify(report));
    if (
      report.rejected_accounts > 0
      || rejectedForeignKeys > 0
      || uploadChecksums.invalid > 0
      || uploadChecksums.missing > 0
      || conflicts.size > 0
      || companyIdsMissingInTarget > 0
    ) {
      process.exitCode = 1;
      return;
    }
    if (!options.apply) return;

    const profileRows = profileUpsertsFromMappings(verifiedMappings);
    for (let offset = 0; offset < profileRows.length; offset += options.batchSize) {
      const { error } = await supabase.from('profiles').upsert(
        profileRows.slice(offset, offset + options.batchSize),
        { onConflict: 'id' },
      );
      if (error) {
        throw new MigrationError(`Profile upsert failed (${error.code ?? 'unknown'}).`);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  run().catch((error: unknown) => {
    if (error instanceof MigrationError) {
      console.error(`Migration audit failed: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    const code = typeof error === 'object' && error !== null && 'code' in error
      && typeof error.code === 'string'
      ? error.code
      : 'unexpected';
    console.error(`Migration audit failed (${code}). Verify the protected database and Supabase configuration.`);
    process.exitCode = 1;
  });
}
