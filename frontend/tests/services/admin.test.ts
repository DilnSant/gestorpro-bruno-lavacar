import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdminCompany, listAdminCompanies } from '../../src/lib/services/admin';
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

  it('creates_a_company_only_for_platform_admin_and_normalizes_its_cnpj', async () => {
    mocks.from
      .mockReturnValueOnce(createQuery({ data: { id: 'user-1', role: 'platform_admin', company_id: null }, error: null }))
      .mockReturnValueOnce(createQuery({ data: { id: 'company-1' }, error: null }));
    await createAdminCompany({
      name: ' Oficina Nova ', trade_name: ' Nova ', legal_name: null, cnpj: '12.345.678/0001-99',
      phone: null, email: ' CONTATO@EXAMPLE.COM ', address: null, status: 'active',
    });
    const companyInsert = mocks.from.mock.results[1]?.value;
    expect(companyInsert.insert).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Oficina Nova', trade_name: 'Nova', cnpj: '12345678000199', email: 'contato@example.com',
    }));
  });

  it('prevents_company_creation_for_company_admin', async () => {
    mocks.from.mockReturnValueOnce(createQuery({ data: { id: 'user-1', role: 'company_admin', company_id: 'company-1' }, error: null }));
    await expect(createAdminCompany({
      name: 'Outra', trade_name: null, legal_name: null, cnpj: '12345678000199',
      phone: null, email: null, address: null, status: 'active',
    })).rejects.toThrow('Acesso restrito à administração da plataforma.');
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });
});
