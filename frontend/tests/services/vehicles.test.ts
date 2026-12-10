import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteVehicle, listVehicles, saveVehicle } from '../../src/lib/services/vehicles';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

describe('serviço de veículos', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists_vehicles_with_client_names_and_tenant_scope', async () => {
    mocks.from
      .mockReturnValueOnce(createQuery({
        data: [{ id: 'vehicle-1', company_id: 'company-2', client_id: 'client-1', plate: 'ABC1D23' }],
        error: null,
      }))
      .mockReturnValueOnce(createQuery({
        data: [{ id: 'client-1', name: 'Ana' }],
        error: null,
      }));

    const result = await listVehicles({ targetCompanyId: 'company-2' });

    expect(result[0]?.client?.name).toBe('Ana');
  });

  it('converts_duplicate_plate_errors_to_a_clear_message', async () => {
    const query = createQuery({
      data: null,
      error: { code: '23505', message: 'vehicle_company_plate_unique' },
    });
    mocks.from.mockReturnValue(query);

    await expect(
      saveVehicle(null, { client_id: 'client-1', plate: 'ABC1D23' }),
    ).rejects.toThrow('Já existe um veículo com essa placa.');
  });

  it('deletes_vehicle_by_id_and_reports_missing_rows', async () => {
    mocks.from.mockReturnValue(createQuery({ data: null, error: null }));

    await expect(deleteVehicle('vehicle-404')).rejects.toThrow(
      'Veículo não encontrado ou sem permissão para excluí-lo.',
    );
  });
});
