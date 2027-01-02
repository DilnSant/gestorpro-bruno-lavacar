import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createUploadFileHandler, type UploadDependencies } from './handler.ts';

describe('upload-file Edge Function', () => {
  let state: {
    role: string;
    companyId: string | null;
    isActive: boolean;
    email: string;
    companies: Set<string>;
    notes: Map<string, { company_id: string }>;
    uploads: Array<{ path: string; mime: string; bytes: Uint8Array }>;
  };
  let dependencies: UploadDependencies;

  beforeEach(() => {
    state = {
      role: 'company_admin',
      companyId: 'company-1',
      isActive: true,
      email: 'admin@example.com',
      companies: new Set(['company-1', 'company-2']),
      notes: new Map([['note-1', { company_id: 'company-1' }]]),
      uploads: [],
    };
    dependencies = {
      authenticate: async (token) => (token === 'valid-token' ? { id: 'admin-1', email: state.email } : null),
      getProfile: async () => ({
        role: state.role,
        company_id: state.companyId,
        is_active: state.isActive,
      }),
      getCompany: async (companyId) => (
        state.companies.has(companyId) ? { id: companyId } : null
      ),
      getNote: async (noteId) => state.notes.get(noteId) ?? null,
      uploadObject: async (path, bytes, mime) => {
        state.uploads.push({ path, bytes, mime });
      },
    };
  });

  const request = (
    filename: string,
    bytes: Uint8Array,
    resource: unknown = { type: 'company_logo' },
    authorization = 'Bearer valid-token',
    mime = 'image/png',
  ) => {
    const form = new FormData();
    form.set('resource', JSON.stringify(resource));
    const fileBytes = new Uint8Array(new ArrayBuffer(bytes.byteLength));
    fileBytes.set(bytes);
    form.set('file', new File([fileBytes.buffer], filename, { type: mime }));
    return new Request('https://example.test/functions/v1/upload-file', {
      method: 'POST',
      headers: { authorization },
      body: form,
    });
  };

  it('rejects_disallowed_file_content', async () => {
    const response = await createUploadFileHandler(dependencies)(
      request('script.svg', new TextEncoder().encode('<svg/>'), undefined, undefined, 'image/svg+xml'),
    );

    assert.equal(response.status, 400);
    assert.equal(state.uploads.length, 0);
  });

  it('upload_file_rejects_mismatched_magic_bytes', async () => {
    const response = await createUploadFileHandler(dependencies)(
      request('fake.png', new TextEncoder().encode('<html>not an image</html>')),
    );

    assert.equal(response.status, 400);
    assert.equal(state.uploads.length, 0);
  });

  it('rejects_files_over_10_mib', async () => {
    const response = await createUploadFileHandler(dependencies)(
      request('large.png', new Uint8Array(10 * 1024 * 1024 + 1)),
    );

    assert.equal(response.status, 413);
    assert.equal(state.uploads.length, 0);
  });

  it('rejects_gif_for_company_logo_even_with_valid_magic_bytes', async () => {
    const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    const response = await createUploadFileHandler(dependencies)(
      request('logo.gif', gif, { type: 'company_logo' }, 'Bearer valid-token', 'image/gif'),
    );

    assert.equal(response.status, 400);
    assert.equal(state.uploads.length, 0);
  });

  it('rejects_a_company_logo_when_extension_does_not_match_magic_bytes', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const response = await createUploadFileHandler(dependencies)(
      request('logo.jpg', png, { type: 'company_logo' }, 'Bearer valid-token', 'image/png'),
    );

    assert.equal(response.status, 400);
    assert.equal(state.uploads.length, 0);
  });

  it('stores_a_logo_under_the_authenticated_company', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const response = await createUploadFileHandler(dependencies)(
      request('logo.png', png),
    );
    const body = await response.json() as { file: { path: string; mime: string } };

    assert.equal(response.status, 201);
    assert.match(body.file.path, /^company-1\/logos\/[a-f0-9-]+\.png$/);
    assert.equal(body.file.mime, 'image/png');
    assert.equal(state.uploads.length, 1);
  });

  it('rejects_a_note_from_another_company', async () => {
    state.notes.set('note-other', { company_id: 'company-2' });
    const response = await createUploadFileHandler(dependencies)(
      request(
        'attachment.png',
        Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        { type: 'note', noteId: 'note-other' },
      ),
    );

    assert.equal(response.status, 403);
    assert.equal(state.uploads.length, 0);
  });

  it('rejects_staff_uploads_and_forged_resource_fields', async () => {
    state.role = 'staff';
    const response = await createUploadFileHandler(dependencies)(
      request(
        'logo.png',
        Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        { type: 'company_logo', companyId: 'company-2', role: 'platform_admin' },
      ),
    );

    assert.equal(response.status, 400);
    assert.equal(state.uploads.length, 0);
  });

  it('rejects profiles without positively active status', async () => {
    state.isActive = false;
    const response = await createUploadFileHandler(dependencies)(
      request('logo.png', Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    );
    assert.equal(response.status, 403);
    assert.equal(state.uploads.length, 0);
  });

  it('rejects a non-canonical platform_admin identity', async () => {
    state.role = 'platform_admin';
    state.companyId = null;
    state.email = 'other@example.com';
    const response = await createUploadFileHandler(dependencies)(
      request('logo.png', Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), { type: 'company_logo', companyId: 'company-1' }),
    );
    assert.equal(response.status, 403);
    assert.equal(state.uploads.length, 0);
  });

  it('allows the active canonical platform administrator to upload a company logo', async () => {
    state.role = 'platform_admin';
    state.companyId = null;
    state.email = 'dilneysantos.developer@gmail.com';
    const response = await createUploadFileHandler(dependencies)(
      request(
        'logo.png',
        Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        { type: 'company_logo', companyId: 'company-2' },
      ),
    );

    assert.equal(response.status, 201);
    assert.equal(state.uploads.length, 1);
    assert.match(state.uploads[0].path, /^company-2\/logos\//);
  });

});
