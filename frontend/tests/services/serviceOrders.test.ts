import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createServiceOrder,
  deleteServiceOrder,
  getServiceOrder,
  listServiceOrders,
  transitionServiceOrder,
  updateServiceOrder,
} from '../../src/lib/services/serviceOrders';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

const orderRow = {
  id: 'order-1',
  company_id: 'company-1',
  order_number: 'OS-0001',
  client_id: 'client-1',
  vehicle_id: 'vehicle-1',
  client_name_snapshot: 'Ana',
  vehicle_plate_snapshot: 'ABC1D23',
  vehicle_desc_snapshot: 'Honda Civic',
  client_phone_snapshot: '(48) 99999-0000',
  vehicle_color_snapshot: 'Preto',
  vehicle_porte_snapshot: 'Sedan',
  vehicle_km_snapshot: 12000,
  status: 'pending',
  entry_date: '2026-12-10T12:00:00.000Z',
  entry_time: '09:00',
  estimated_date: null,
  completion_date: null,
  checklist_avarias: null,
  payment_method: null,
  description: null,
  notes: null,
  labor_total_cents: 15990,
  parts_total_cents: 0,
  discount_cents: 500,
  total_amount_cents: 15490,
  from_quote_id: null,
  created_by_id: 'staff-1',
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
};

describe('serviço de ordens de serviço', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates_order_through_atomic_rpc_with_money_in_cents', async () => {
    mocks.rpc.mockResolvedValue({ data: orderRow, error: null });
    mocks.from.mockReturnValueOnce(createQuery({ data: orderRow, error: null }))
      .mockReturnValueOnce(createQuery({
        data: [{
          id: 'item-1',
          company_id: 'company-1',
          service_order_id: 'order-1',
          type: 'service',
          catalog_item_id: null,
          description: 'Lavagem técnica',
          quantity: 1,
          unit_price_cents: 15990,
          total_cents: 15990,
          position: 0,
          createdAt: '2026-12-10T12:00:00.000Z',
        }],
        error: null,
      }))
      .mockReturnValueOnce(createQuery({ data: [], error: null }));

    await createServiceOrder({
      client_id: 'client-1',
      vehicle_id: 'vehicle-1',
      discount: 5,
      items: [{
        type: 'service',
        description: 'Lavagem técnica',
        quantity: 1,
        unit_price: 159.9,
        total: 159.9,
      }],
    });

    expect(mocks.rpc).toHaveBeenCalledWith('create_service_order', {
      p_company_id: null,
      p_input: expect.objectContaining({
        client_id: 'client-1',
        vehicle_id: 'vehicle-1',
        discount_cents: 500,
        items: [expect.objectContaining({
          description: 'Lavagem técnica',
          unit_price_cents: 15990,
        })],
      }),
    });
  });

  it('maps_cents_to_the_existing_order_form_contract', async () => {
    mocks.from
      .mockReturnValueOnce(createQuery({ data: orderRow, error: null }))
      .mockReturnValueOnce(createQuery({
        data: [{
          id: 'item-1',
          company_id: 'company-1',
          service_order_id: 'order-1',
          type: 'service',
          catalog_item_id: null,
          description: 'Lavagem técnica',
          quantity: 1,
          unit_price_cents: 15990,
          total_cents: 15990,
          position: 0,
          createdAt: '2026-12-10T12:00:00.000Z',
        }],
        error: null,
      }))
      .mockReturnValueOnce(createQuery({ data: [], error: null }));

    const order = await getServiceOrder('order-1');

    expect(order.discount).toBe(5);
    expect(order.total_amount).toBe(154.9);
    expect(order.items[0]).toMatchObject({
      description: 'Lavagem técnica',
      unit_price: 159.9,
      total: 159.9,
    });
  });

  it('lists_only_rows_visible_through_rls_and_applies_platform_display_scope', async () => {
    const query = createQuery({ data: [orderRow], error: null });
    mocks.from
      .mockReturnValueOnce(query)
      .mockReturnValueOnce(createQuery({ data: [], error: null }))
      .mockReturnValueOnce(createQuery({ data: [], error: null }));

    await listServiceOrders({ targetCompanyId: 'company-1' });

    expect(query.eq).toHaveBeenCalledWith('company_id', 'company-1');
  });

  it('surfaces_database_role_denials_for_forbidden_staff_mutation', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'permission denied by row-level security policy' },
    });

    await expect(updateServiceOrder('order-1', {
      client_id: 'client-1',
      vehicle_id: 'vehicle-1',
      items: [],
    })).rejects.toThrow('Você não tem permissão para realizar esta operação.');
  });

  it('uses_the_status_transition_rpc_and_refreshes_the_order', async () => {
    mocks.rpc.mockResolvedValue({ data: orderRow, error: null });
    mocks.from
      .mockReturnValueOnce(createQuery({ data: orderRow, error: null }))
      .mockReturnValueOnce(createQuery({ data: [], error: null }))
      .mockReturnValueOnce(createQuery({ data: [], error: null }));

    await transitionServiceOrder('order-1', 'in_progress');

    expect(mocks.rpc).toHaveBeenCalledWith('transition_service_order', {
      p_id: 'order-1',
      p_status: 'in_progress',
    });
  });

  it('deletes_orders_through_the_authorized_rpc', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    await deleteServiceOrder('order-1');

    expect(mocks.rpc).toHaveBeenCalledWith('delete_service_order', { p_id: 'order-1' });
  });

  it('concurrent_order_creates_have_unique_numbers', async () => {
    let orderNumber = 0;
    const ordersById = new Map<string, typeof orderRow>();
    mocks.rpc.mockImplementation(async () => ({
      data: (() => {
        const n = ++orderNumber;
        const row = {
        ...orderRow,
          id: `order-${n}`,
          order_number: `OS-${String(n).padStart(4, '0')}`,
        };
        ordersById.set(row.id, row);
        return row;
      })(),
      error: null,
    }));
    mocks.from.mockImplementation((table: string) => {
      if (table === 'ServiceOrder') {
        let id = '';
        let query: {
          select: () => typeof query;
          eq: (_column: string, value: string) => typeof query;
          maybeSingle: () => Promise<{ data: typeof orderRow | null; error: null }>;
        };
        query = {
          select: () => query,
          eq: (_column, value) => {
            id = value;
            return query;
          },
          maybeSingle: async () => ({ data: ordersById.get(id) ?? null, error: null }),
        };
        return query;
      }
      return createQuery({ data: [], error: null });
    });

    const orders = await Promise.all([
      createServiceOrder({
        client_id: 'client-1',
        vehicle_id: 'vehicle-1',
        items: [],
      }),
      createServiceOrder({
        client_id: 'client-1',
        vehicle_id: 'vehicle-1',
        items: [],
      }),
    ]);

    expect(new Set(orders.map((order) => order.order_number)).size).toBe(2);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});
