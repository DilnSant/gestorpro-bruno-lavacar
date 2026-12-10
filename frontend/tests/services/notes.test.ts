import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveNote } from '../../src/lib/services/notes';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), auth: { getUser: vi.fn() } }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));
const storage = vi.hoisted(() => ({ createSignedFileUrl: vi.fn() }));
vi.mock('../../src/lib/services/storage', () => storage);

describe('serviço de notas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storage.createSignedFileUrl.mockResolvedValue('https://storage.test/signed/file');
    mocks.auth.getUser.mockResolvedValue({
      data: { user: { id: 'admin-1' } },
      error: null,
    });
  });

  it('rejects_a_related_record_from_another_company', async () => {
    const profile = createQuery({
      data: { id: 'admin-1', role: 'company_admin', company_id: 'company-1' },
      error: null,
    });
    const client = createQuery({
      data: { id: 'client-other', company_id: 'company-2' },
      error: null,
    });
    const note = createQuery({ data: null, error: null });
    mocks.from.mockImplementation((table: string) => {
      if (table === 'profiles') return profile;
      if (table === 'Client') return client;
      return note;
    });

    await expect(
      saveNote(null, {
        title: 'Nota indevida',
        type: 'client',
        related_id: 'client-other',
        file_urls: [],
      }),
    ).rejects.toThrow('O registro vinculado não pertence à empresa selecionada.');
    expect(note.insert).not.toHaveBeenCalled();
  });

  it('refreshes_signed_attachment_urls_from_stable_file_metadata', async () => {
    const profile = createQuery({
      data: { id: 'admin-1', role: 'company_admin', company_id: 'company-1' },
      error: null,
    });
    const row = {
      id: 'note-1',
      company_id: 'company-1',
      title: 'Laudo',
      content: null,
      type: 'general',
      related_id: null,
      file_urls: JSON.stringify([{
        path: 'company-1/notes/note-1/file.pdf',
        name: 'laudo.pdf',
        size: 20,
        mime: 'application/pdf',
      }]),
      createdAt: '2026-12-10T12:00:00.000Z',
      updatedAt: '2026-12-10T12:00:00.000Z',
    };
    const notes = createQuery({ data: [row], error: null });
    mocks.from.mockReturnValueOnce(profile).mockReturnValueOnce(notes);

    await expect((await import('../../src/lib/services/notes')).listNotes()).resolves.toMatchObject([
      {
        files: [{
          path: 'company-1/notes/note-1/file.pdf',
          name: 'laudo.pdf',
          view_url: 'https://storage.test/signed/file',
        }],
      },
    ]);
    expect(storage.createSignedFileUrl).toHaveBeenCalledWith(
      'company-1/notes/note-1/file.pdf',
    );
  });

  it('persists_stable_attachment_metadata_without_signed_urls', async () => {
    const profile = createQuery({
      data: { id: 'admin-1', role: 'company_admin', company_id: 'company-1' },
      error: null,
    });
    const note = createQuery({
      data: {
        id: 'note-1',
        company_id: 'company-1',
        title: 'Laudo',
        content: null,
        type: 'general',
        related_id: null,
        file_urls: null,
        createdAt: '2026-12-10T12:00:00.000Z',
        updatedAt: '2026-12-10T12:00:00.000Z',
      },
      error: null,
    });
    mocks.from.mockReturnValueOnce(profile).mockReturnValueOnce(note);

    const { saveNote: save } = await import('../../src/lib/services/notes');
    await save('note-1', {
      title: 'Laudo',
      type: 'general',
      file_urls: [{
        path: 'company-1/notes/note-1/file.pdf',
        name: 'laudo.pdf',
        size: 20,
        mime: 'application/pdf',
        view_url: 'https://storage.test/signed/temporary',
      }],
    } as never);

    const draft = note.update.mock.calls[0]?.[0] as { file_urls: string };
    expect(JSON.parse(draft.file_urls)).toEqual([{
      path: 'company-1/notes/note-1/file.pdf',
      name: 'laudo.pdf',
      size: 20,
      mime: 'application/pdf',
    }]);
    expect(draft.file_urls).not.toContain('signed');
  });
});
