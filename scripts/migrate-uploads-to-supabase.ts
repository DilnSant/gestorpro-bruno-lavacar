import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type LegacyReference = { type: 'id' | 'storage_key'; value: string };
type LegacyUpload = {
  id: string;
  company_id: string;
  storage_key: string;
  data: Uint8Array;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  checksum_sha256: string | null;
  deleted_at: Date | null;
};
type LegacyCompany = { id: string; logo_url: string | null };
type LegacyNote = { id: string; company_id: string; file_urls: string | null };
type StoredFileReference = {
  path: string;
  name: string;
  size: number;
  mime: string;
  checksum_sha256?: string;
};
type Resource =
  | { type: 'company_logo' }
  | { type: 'note'; noteId: string };

type MigrationSource = {
  listCompanies: () => Promise<LegacyCompany[]>;
  listNotes: () => Promise<LegacyNote[]>;
  findUploads: (references: LegacyReference[]) => Promise<LegacyUpload[]>;
};

type MigrationTarget = {
  upload: (path: string, data: Uint8Array, mime: string) => Promise<void>;
  updateCompanyLogo: (companyId: string, path: string) => Promise<void>;
  updateNoteFiles: (noteId: string, files: StoredFileReference[]) => Promise<void>;
};

export type UploadMigrationReport = {
  dryRun: boolean;
  referencedFiles: number;
  plannedOrUploadedObjects: number;
  companiesUpdated: number;
  notesUpdated: number;
  errors: number;
};

const MIME_EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
};

function referenceKey(reference: LegacyReference) {
  return `${reference.type}:${reference.value}`;
}

function safeSegment(value: string) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new Error('Legacy IDs cannot form a safe storage path.');
  }
}

export function resolveLegacyUploadReference(value: unknown): LegacyReference | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const clean = value.trim().split('?')[0]!;
  if (clean.startsWith('/api/files/')) {
    const id = clean.slice('/api/files/'.length);
    return id ? { type: 'id', value: id } : null;
  }
  if (clean.startsWith('/uploads/')) {
    const storageKey = clean.slice('/uploads/'.length);
    return storageKey ? { type: 'storage_key', value: storageKey } : null;
  }
  return null;
}

export function targetStoragePath(
  upload: Pick<LegacyUpload, 'id' | 'company_id' | 'mime_type'>,
  resource: Resource,
) {
  safeSegment(upload.id);
  safeSegment(upload.company_id);
  const extension = MIME_EXTENSIONS[upload.mime_type];
  if (!extension) throw new Error('Legacy upload has an unsupported MIME type.');
  if (resource.type === 'company_logo') {
    return `${upload.company_id}/logos/${upload.id}${extension}`;
  }
  safeSegment(resource.noteId);
  return `${upload.company_id}/notes/${resource.noteId}/${upload.id}${extension}`;
}

export function sha256(data: Uint8Array) {
  return createHash('sha256').update(data).digest('hex');
}

function parseNoteFiles(fileUrls: string | null) {
  if (!fileUrls) return { files: [] as Array<StoredFileReference | LegacyReference>, invalid: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileUrls);
  } catch {
    return { files: [], invalid: true };
  }
  if (!Array.isArray(parsed)) return { files: [], invalid: true };

  const files: Array<StoredFileReference | LegacyReference> = [];
  let invalid = false;
  for (const value of parsed) {
    if (
      typeof value === 'object'
      && value !== null
      && 'path' in value
      && typeof value.path === 'string'
      && 'name' in value
      && typeof value.name === 'string'
      && 'size' in value
      && typeof value.size === 'number'
      && 'mime' in value
      && typeof value.mime === 'string'
    ) {
      files.push(value as StoredFileReference);
      continue;
    }
    const reference = resolveLegacyUploadReference(value);
    if (reference) files.push(reference);
    else invalid = true;
  }
  return { files, invalid };
}

function usageKey(usage: { type: 'company_logo'; companyId: string } | {
  type: 'note';
  noteId: string;
  index: number;
}) {
  return usage.type === 'company_logo'
    ? `company:${usage.companyId}`
    : `note:${usage.noteId}:${usage.index}`;
}

export async function migrateLegacyUploads(
  source: MigrationSource,
  target: MigrationTarget,
  options: { dryRun?: boolean; batchSize?: number } = {},
): Promise<UploadMigrationReport> {
  const dryRun = options.dryRun ?? true;
  const batchSize = options.batchSize ?? 10;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 25) {
    throw new Error('Batch size must be an integer between 1 and 25.');
  }

  const [companies, notes] = await Promise.all([
    source.listCompanies(),
    source.listNotes(),
  ]);
  const report: UploadMigrationReport = {
    dryRun,
    referencedFiles: 0,
    plannedOrUploadedObjects: 0,
    companiesUpdated: 0,
    notesUpdated: 0,
    errors: 0,
  };
  const usagesByReference = new Map<string, Array<{
    key: string;
    companyId: string;
    resource: Resource;
  }>>();
  const companyResults = new Map<string, { reference: LegacyReference; path?: string; failed: boolean }>();
  const noteResults = new Map<string, {
    companyId: string;
    files: Array<StoredFileReference | LegacyReference | null>;
    failed: boolean;
    needsUpdate: boolean;
  }>();

  const addUsage = (
    reference: LegacyReference,
    usage: { key: string; companyId: string; resource: Resource },
  ) => {
    const key = referenceKey(reference);
    const usages = usagesByReference.get(key) ?? [];
    usages.push(usage);
    usagesByReference.set(key, usages);
  };

  for (const company of companies) {
    if (!company.logo_url) continue;
    const reference = resolveLegacyUploadReference(company.logo_url);
    if (!reference) {
      report.errors += 1;
      continue;
    }
    companyResults.set(company.id, { reference, failed: false });
    addUsage(reference, {
      key: usageKey({ type: 'company_logo', companyId: company.id }),
      companyId: company.id,
      resource: { type: 'company_logo' },
    });
  }

  for (const note of notes) {
    const parsed = parseNoteFiles(note.file_urls);
    const result = {
      companyId: note.company_id,
      files: parsed.files.map((file) => (
        'type' in file ? file : file
      )) as Array<StoredFileReference | LegacyReference | null>,
      failed: parsed.invalid,
      needsUpdate: parsed.files.some((file) => 'type' in file),
    };
    if (parsed.invalid) report.errors += 1;
    noteResults.set(note.id, result);
    for (const [index, file] of parsed.files.entries()) {
      if (!('type' in file)) continue;
      addUsage(file, {
        key: usageKey({ type: 'note', noteId: note.id, index }),
        companyId: note.company_id,
        resource: { type: 'note', noteId: note.id },
      });
    }
  }

  const referenceKeys = [...usagesByReference.keys()];
  const foundReferences = new Set<string>();
  const pathResults = new Map<string, { path: string; failed: boolean }>();
  const uploadedPaths = new Set<string>();

  for (let offset = 0; offset < referenceKeys.length; offset += batchSize) {
    const batch = referenceKeys.slice(offset, offset + batchSize)
      .map((key) => usagesByReference.get(key)![0]!)
      .map((usage, index) => {
        const key = referenceKeys[offset + index]!;
        const split = key.indexOf(':');
        return { key, reference: { type: key.slice(0, split) as LegacyReference['type'], value: key.slice(split + 1) } };
      });
    const uploads = await source.findUploads(batch.map((entry) => entry.reference));
    const uploadsByKey = new Map<string, LegacyUpload>();
    for (const upload of uploads) {
      uploadsByKey.set(referenceKey({ type: 'id', value: upload.id }), upload);
      uploadsByKey.set(referenceKey({ type: 'storage_key', value: upload.storage_key }), upload);
    }

    for (const entry of batch) {
      const upload = uploadsByKey.get(entry.key);
      if (!upload) {
        report.errors += 1;
        for (const usage of usagesByReference.get(entry.key) ?? []) {
          if (usage.resource.type === 'company_logo') {
            const result = companyResults.get(usage.key.slice('company:'.length));
            if (result) result.failed = true;
          } else {
            const result = noteResults.get(usage.resource.noteId);
            if (result) result.failed = true;
          }
        }
        continue;
      }

      foundReferences.add(entry.key);
      const bytes = new Uint8Array(upload.data);
      const checksum = sha256(bytes);
      if (
        (upload.checksum_sha256 && checksum !== upload.checksum_sha256)
        || (upload.size_bytes > 0 && bytes.byteLength !== upload.size_bytes)
      ) {
        report.errors += 1;
        for (const usage of usagesByReference.get(entry.key) ?? []) {
          if (usage.resource.type === 'company_logo') {
            const result = companyResults.get(usage.key.slice('company:'.length));
            if (result) result.failed = true;
          } else {
            const result = noteResults.get(usage.resource.noteId);
            if (result) result.failed = true;
          }
        }
        continue;
      }

      const usages = usagesByReference.get(entry.key) ?? [];
      for (const usage of usages) {
        if (usage.companyId !== upload.company_id) {
          report.errors += 1;
          if (usage.resource.type === 'company_logo') {
            const result = companyResults.get(usage.key.slice('company:'.length));
            if (result) result.failed = true;
          } else {
            const result = noteResults.get(usage.resource.noteId);
            if (result) result.failed = true;
          }
          continue;
        }
        let path: string;
        try {
          path = targetStoragePath(upload, usage.resource);
        } catch {
          report.errors += 1;
          if (usage.resource.type === 'company_logo') {
            const result = companyResults.get(usage.key.slice('company:'.length));
            if (result) result.failed = true;
          } else {
            const result = noteResults.get(usage.resource.noteId);
            if (result) result.failed = true;
          }
          continue;
        }
        const previous = pathResults.get(usage.key);
        if (previous?.failed) continue;
        if (!uploadedPaths.has(path)) {
          try {
            if (!dryRun) await target.upload(path, bytes, upload.mime_type);
            uploadedPaths.add(path);
            report.plannedOrUploadedObjects += 1;
          } catch {
            report.errors += 1;
            pathResults.set(usage.key, { path, failed: true });
            if (usage.resource.type === 'company_logo') {
              const result = companyResults.get(usage.key.slice('company:'.length));
              if (result) result.failed = true;
            } else {
              const result = noteResults.get(usage.resource.noteId);
              if (result) result.failed = true;
            }
            continue;
          }
        }

        pathResults.set(usage.key, { path, failed: false });
        if (usage.resource.type === 'company_logo') {
          const result = companyResults.get(usage.key.slice('company:'.length));
          if (result) result.path = path;
        } else {
          const result = noteResults.get(usage.resource.noteId);
          if (result) {
            result.files[Number(usage.key.split(':').at(-1))] = {
              path,
              name: upload.original_name,
              size: upload.size_bytes,
              mime: upload.mime_type,
              checksum_sha256: checksum,
            };
          }
        }
      }
    }
  }

  report.referencedFiles = foundReferences.size;
  for (const [companyId, result] of companyResults) {
    if (result.failed || !result.path) continue;
    try {
      if (!dryRun) await target.updateCompanyLogo(companyId, result.path);
      report.companiesUpdated += 1;
    } catch {
      report.errors += 1;
    }
  }
  for (const [noteId, result] of noteResults) {
    if (
      result.failed
      || !result.needsUpdate
      || result.files.some((file) => file === null || (file !== null && 'type' in file))
    ) {
      continue;
    }
    const files = result.files as StoredFileReference[];
    try {
      if (!dryRun) await target.updateNoteFiles(noteId, files);
      report.notesUpdated += 1;
    } catch {
      report.errors += 1;
    }
  }

  return report;
}

type PrismaLike = {
  company: { findMany: (query: unknown) => Promise<LegacyCompany[]> };
  note: { findMany: (query: unknown) => Promise<LegacyNote[]> };
  upload: { findMany: (query: unknown) => Promise<LegacyUpload[]> };
  $disconnect: () => Promise<void>;
};

function requiredEnvironment(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function secretKey() {
  const direct = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (direct) return direct;
  const keySet = process.env.SUPABASE_SECRET_KEYS;
  if (keySet) {
    const parsed = JSON.parse(keySet) as { default?: unknown };
    if (typeof parsed.default === 'string' && parsed.default) return parsed.default;
  }
  throw new Error('Missing a server-side Supabase secret key.');
}

function createTarget(baseUrl: string, key: string): MigrationTarget {
  const base = baseUrl.replace(/\/+$/, '');
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
  };
  const objectUrl = (path: string) => (
    `${base}/storage/v1/object/bruno-private/${path.split('/').map(encodeURIComponent).join('/')}`
  );
  const updateRow = async (table: string, id: string, body: unknown) => {
    const response = await fetch(
      `${base}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
      },
    );
    if (!response.ok) throw new Error('PostgREST update failed.');
    const rows = await response.json() as unknown[];
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error('PostgREST update did not match exactly one row.');
    }
  };

  return {
    upload: async (path, data, mime) => {
      const response = await fetch(objectUrl(path), {
        method: 'POST',
        headers: { ...headers, 'Content-Type': mime, 'x-upsert': 'true' },
        body: data,
      });
      if (!response.ok) throw new Error('Storage upload failed.');
    },
    updateCompanyLogo: async (companyId, path) => (
      updateRow('Company', companyId, { logo_storage_key: path, logo_url: null })
    ),
    updateNoteFiles: async (noteId, files) => (
      updateRow('Note', noteId, { file_urls: JSON.stringify(files) })
    ),
  };
}

async function runCli() {
  const apply = process.argv.includes('--apply');
  const legacyDatabaseUrl = requiredEnvironment('LEGACY_DATABASE_URL');
  if (process.env.DATABASE_URL !== legacyDatabaseUrl) {
    process.env.DATABASE_URL = legacyDatabaseUrl;
  }
  const supabaseUrl = requiredEnvironment('SUPABASE_URL');
  const key = apply ? secretKey() : '';
  const backendRequire = createRequire(new URL('../backend/package.json', import.meta.url));
  const prismaModule = backendRequire('@prisma/client') as {
    PrismaClient: new (options: unknown) => PrismaLike;
  };
  const prisma = new prismaModule.PrismaClient({
    datasources: { db: { url: legacyDatabaseUrl } },
  });
  const batchArgument = process.argv.find((argument) => argument.startsWith('--batch-size='));
  const batchSize = batchArgument ? Number(batchArgument.slice('--batch-size='.length)) : 10;

  try {
    const source: MigrationSource = {
      listCompanies: () => prisma.company.findMany({
        select: { id: true, logo_url: true },
      }),
      listNotes: () => prisma.note.findMany({
        select: { id: true, company_id: true, file_urls: true },
      }),
      findUploads: (references) => {
        const ids = references.filter((reference) => reference.type === 'id')
          .map((reference) => reference.value);
        const storageKeys = references.filter((reference) => reference.type === 'storage_key')
          .map((reference) => reference.value);
        const OR: Array<Record<string, unknown>> = [];
        if (ids.length > 0) OR.push({ id: { in: ids } });
        if (storageKeys.length > 0) OR.push({ storage_key: { in: storageKeys } });
        return prisma.upload.findMany({
          where: { deleted_at: null, OR },
        });
      },
    };
    const target = apply
      ? createTarget(supabaseUrl, key)
      : {
          upload: async () => {},
          updateCompanyLogo: async () => {},
          updateNoteFiles: async () => {},
        };
    const report = await migrateLegacyUploads(source, target, {
      dryRun: !apply,
      batchSize,
    });
    console.log(JSON.stringify(report));
    if (report.errors > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli().catch(() => {
    console.error('Upload migration failed. Review environment configuration and the source database.');
    process.exitCode = 1;
  });
}
