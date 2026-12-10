import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveLegacyUploadReference,
  migrateLegacyUploads,
  sha256,
  targetStoragePath,
} from './migrate-uploads-to-supabase.ts';

test('resolves both legacy API references to stable upload identities', () => {
  assert.deepEqual(
    resolveLegacyUploadReference('/api/files/upload-1?t=expired'),
    { type: 'id', value: 'upload-1' },
  );
  assert.deepEqual(
    resolveLegacyUploadReference('/uploads/company-1/object-1'),
    { type: 'storage_key', value: 'company-1/object-1' },
  );
});

test('creates deterministic paths scoped to the owning company resource', () => {
  const upload = {
    id: 'upload-1',
    company_id: 'company-1',
    mime_type: 'application/pdf',
  };

  assert.equal(
    targetStoragePath(upload, { type: 'note', noteId: 'note-1' }),
    'company-1/notes/note-1/upload-1.pdf',
  );
  assert.equal(
    targetStoragePath(upload, { type: 'company_logo' }),
    'company-1/logos/upload-1.pdf',
  );
});

test('rejects unsafe IDs and unsupported MIME types from object paths', () => {
  assert.throws(
    () => targetStoragePath({
      id: 'upload-1',
      company_id: '../other',
      mime_type: 'image/png',
    }, { type: 'company_logo' }),
    /safe storage path/,
  );
  assert.throws(
    () => targetStoragePath({
      id: 'upload-1',
      company_id: 'company-1',
      mime_type: 'image/svg+xml',
    }, { type: 'company_logo' }),
    /unsupported MIME type/,
  );
});

test('computes SHA-256 without exposing the source bytes', () => {
  assert.equal(sha256(new TextEncoder().encode('file bytes')), '4f85ab790f08374b7408ce7463ee3fe0d20fc8f7ab2a5df649f4dc53386eabc4');
});

test('does not rewrite notes that have no legacy upload references', async () => {
  let noteUpdates = 0;
  const report = await migrateLegacyUploads(
    {
      listCompanies: async () => [],
      listNotes: async () => [{
        id: 'note-1',
        company_id: 'company-1',
        file_urls: JSON.stringify([{
          path: 'company-1/notes/note-1/already-migrated.pdf',
          name: 'laudo.pdf',
          size: 20,
          mime: 'application/pdf',
        }]),
      }],
      findUploads: async () => [],
    },
    {
      upload: async () => {},
      updateCompanyLogo: async () => {},
      updateNoteFiles: async () => { noteUpdates += 1; },
    },
    { dryRun: false },
  );

  assert.equal(report.notesUpdated, 0);
  assert.equal(noteUpdates, 0);
});
