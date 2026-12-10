import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importClients, listClients, saveClient } from '../../src/lib/services/clients';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

describe('serviço de clientes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists_clients_and_related_vehicles_with_the_selected_company_filter', async () => {
    const clients = createQuery({
      data: [{ id: 'client-1', company_id: 'company-2', name: 'Ana', phone: null }],
      error: null,
    });
    const vehicles = createQuery({
      data: [{
        id: 'vehicle-1',
        company_id: 'company-2',
        client_id: 'client-1',
        plate: 'ABC1D23',
        brand: 'Honda',
        model: 'Civic',
        color: 'Preto',
        porte: 'Sedan',
      }],
      error: null,
    });
    mocks.from.mockReturnValueOnce(clients).mockReturnValueOnce(vehicles);

    const result = await listClients({ targetCompanyId: 'company-2' });

    expect(result[0]?.vehicles).toEqual([
      expect.objectContaining({ id: 'vehicle-1', plate: 'ABC1D23' }),
    ]);
    expect(clients.eq).toHaveBeenCalledWith('company_id', 'company-2');
    expect(vehicles.eq).toHaveBeenCalledWith('company_id', 'company-2');
  });

  it('creates_client_and_optional_vehicle_in_one_authorized_rpc', async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        id: 'client-1',
        company_id: 'company-2',
        name: 'Ana',
        phone: null,
        vehicles: [{ id: 'vehicle-1', plate: 'ABC1D23' }],
      },
      error: null,
    });

    const result = await saveClient(
      null,
      {
        name: 'Ana',
        vehicle: { plate: 'ABC1D23', brand: 'Honda', model: 'Civic' },
      },
      'company-2',
    );

    expect(mocks.rpc).toHaveBeenCalledWith('create_client_with_vehicle', {
      p_input: {
        address: null,
        cpf_cnpj: null,
        email: null,
        name: 'Ana',
        notes: null,
        phone: null,
        vehicle: { plate: 'ABC1D23', brand: 'Honda', model: 'Civic' },
        company_id: 'company-2',
      },
    });
    expect(result.id).toBe('client-1');
  });

  it('imports_valid_rows_and_skips_duplicate_tax_ids', async () => {
    mocks.rpc
      .mockResolvedValueOnce({
        data: { id: 'client-1', name: 'Ana', company_id: 'company-1' },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: '23505', message: 'Client_company_cpf_cnpj_key' },
      });

    const result = await importClients([
      { name: 'Ana' },
      { name: 'Ana duplicada', cpf_cnpj: '12345678901' },
    ]);

    expect(result).toEqual({ imported: 1, skipped: 1 });
  });
});
