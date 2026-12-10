import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveNote } from '../../src/lib/services/notes';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), auth: { getUser: vi.fn() } }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

describe('serviço de notas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
