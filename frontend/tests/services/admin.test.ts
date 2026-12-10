import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAdminCompanies } from '../../src/lib/services/admin';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), auth: { getUser: vi.fn() } }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

describe('serviço administrativo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.getUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });
  });

  it('exposes_company_listing_only_to_a_platform_admin', async () => {
    mocks.from.mockReturnValueOnce(
      createQuery({
        data: { id: 'user-1', role: 'company_admin', company_id: 'company-1' },
        error: null,
      }),
    );

    await expect(listAdminCompanies()).rejects.toThrow(
      'Acesso restrito à administração da plataforma.',
    );
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });
});
