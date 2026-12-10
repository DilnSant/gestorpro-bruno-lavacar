import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMonthlyClosing } from '../../src/lib/services/reports';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), auth: { getUser: vi.fn() } }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

describe('serviço de relatórios', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.getUser.mockResolvedValue({
      data: { user: { id: 'admin-1' } },
      error: null,
    });
  });

  it('aggregates_cents_only_from_the_selected_company', async () => {
    const profile = createQuery({
      data: { id: 'admin-1', role: 'platform_admin', company_id: null },
      error: null,
    });
    const order = createQuery({
      data: [{
        id: 'order-1',
        company_id: 'company-2',
        order_number: 'OS-0001',
        status: 'completed',
        completion_date: '2026-12-10T12:00:00.000Z',
        entry_date: null,
        createdAt: '2026-12-10T12:00:00.000Z',
        client_name_snapshot: 'Ana',
        vehicle_plate_snapshot: 'ABC1D23',
        vehicle_desc_snapshot: 'Honda Civic',
        payment_method: null,
        total_amount_cents: 15990,
      }],
      error: null,
    });
    const responsibles = createQuery({ data: [], error: null });
    mocks.from.mockImplementation((table: string) => {
      if (table === 'profiles') return profile;
      if (table === 'ServiceOrder') return order;
      if (table === 'ServiceOrderResponsible') return responsibles;
      return createQuery({ data: [], error: null });
    });

    const result = await getMonthlyClosing(12, 2026, { targetCompanyId: 'company-2' });

    expect(result.total_revenue).toBe(159.9);
    expect(result.orders[0]?.total_amount).toBe(159.9);
    expect(order.eq).toHaveBeenCalledWith('company_id', 'company-2');
  });

  it('denies_financial_reports_to_staff', async () => {
    mocks.from.mockReturnValueOnce(
      createQuery({
        data: { id: 'staff-1', role: 'staff', company_id: 'company-1' },
        error: null,
      }),
    );

    await expect(getMonthlyClosing(12, 2026)).rejects.toThrow(
      'Relatórios estão disponíveis apenas para administradores.',
    );
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });
});
