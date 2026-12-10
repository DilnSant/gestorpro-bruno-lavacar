import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCompany, saveCompany } from '../../src/lib/services/company';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), auth: { getUser: vi.fn() } }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

const company = {
  id: 'company-2',
  name: 'Bruno Lava Car',
  logo_storage_key: null,
  logo_url: null,
  primary_color: '#22C55E',
  slogan: null,
  phone: null,
  email: null,
  address: null,
  city_state: 'Florianópolis / SC',
  website: null,
  instagram: null,
  facebook: null,
  cnpj: null,
  domain: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
};

describe('serviço de empresa', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.getUser.mockResolvedValue({
      data: { user: { id: 'admin-1' } },
      error: null,
    });
  });

  it('loads_only_the_company_selected_for_a_platform_admin', async () => {
    const profile = createQuery({
      data: { id: 'admin-1', role: 'platform_admin', company_id: null },
      error: null,
    });
    const selected = createQuery({ data: company, error: null });
    mocks.from.mockReturnValueOnce(profile).mockReturnValueOnce(selected);

    await expect(getCompany({ targetCompanyId: 'company-2' })).resolves.toMatchObject({
      id: 'company-2',
      logo_view_url: null,
    });
    expect(selected.eq).toHaveBeenCalledWith('id', 'company-2');
  });

  it('updates_only_the_resolved_company_and_whitelisted_settings', async () => {
    const profile = createQuery({
      data: { id: 'admin-1', role: 'company_admin', company_id: 'company-2' },
      error: null,
    });
    const update = createQuery({ data: company, error: null });
    mocks.from.mockReturnValueOnce(profile).mockReturnValueOnce(update);

    await saveCompany(
      { name: ' Bruno Lava Car ', primary_color: '#16A34A', role: 'platform_admin' } as never,
    );

    expect(update.update).toHaveBeenCalledWith({
      name: 'Bruno Lava Car',
      primary_color: '#16A34A',
    });
    expect(update.eq).toHaveBeenCalledWith('id', 'company-2');
  });
});
