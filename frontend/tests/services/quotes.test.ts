import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  convertQuote,
  deleteQuote,
  getQuote,
  listQuotes,
  saveQuote,
} from '../../src/lib/services/quotes';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

const quoteRow = {
  id: 'quote-1',
  company_id: 'company-1',
  quote_number: 'ORC-0001',
  client_id: 'client-1',
  vehicle_id: 'vehicle-1',
  client_name_snapshot: 'Ana',
  vehicle_plate_snapshot: 'ABC1D23',
  vehicle_desc_snapshot: 'Honda Civic',
  client_phone_snapshot: '(48) 99999-0000',
  vehicle_color_snapshot: 'Preto',
  vehicle_porte_snapshot: 'Sedan',
  vehicle_km_snapshot: 12000,
  status: 'approved',
  valid_until: '2026-12-31T00:00:00.000Z',
  checklist_avarias: null,
  payment_method: null,
  description: null,
  notes: null,
  labor_total_cents: 15990,
  parts_total_cents: 0,
  discount_cents: 500,
  total_amount_cents: 15490,
  converted_to: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
};

const quoteItem = {
  id: 'quote-item-1',
  company_id: 'company-1',
  quote_id: 'quote-1',
  type: 'service',
  catalog_item_id: null,
  description: 'Lavagem técnica',
  quantity: 1,
  unit_price_cents: 15990,
  total_cents: 15990,
  position: 0,
  createdAt: '2026-12-10T12:00:00.000Z',
};

describe('serviço de orçamentos', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates_quotes_through_rpc_with_money_in_cents', async () => {
    mocks.rpc.mockResolvedValue({ data: quoteRow, error: null });
    mocks.from
      .mockReturnValueOnce(createQuery({ data: quoteRow, error: null }))
      .mockReturnValueOnce(createQuery({ data: [quoteItem], error: null }));

    await saveQuote(null, {
      client_id: 'client-1',
      vehicle_id: 'vehicle-1',
      status: 'approved',
      discount: 5,
      items: [{
        type: 'service',
        description: 'Lavagem técnica',
        quantity: 1,
        unit_price: 159.9,
        total: 159.9,
      }],
    }, 'company-1');

    expect(mocks.rpc).toHaveBeenCalledWith('create_quote', {
      p_company_id: 'company-1',
      p_input: expect.objectContaining({
        client_id: 'client-1',
        vehicle_id: 'vehicle-1',
        status: 'approved',
        discount_cents: 500,
        items: [expect.objectContaining({
          description: 'Lavagem técnica',
          unit_price_cents: 15990,
        })],
      }),
    });
  });

  it('maps_cents_and_items_to_the_existing_quote_form_contract', async () => {
    mocks.from
      .mockReturnValueOnce(createQuery({ data: quoteRow, error: null }))
      .mockReturnValueOnce(createQuery({ data: [quoteItem], error: null }));

    const quote = await getQuote('quote-1');

    expect(quote.discount).toBe(5);
    expect(quote.total_amount).toBe(154.9);
    expect(quote.items[0]).toMatchObject({
      description: 'Lavagem técnica',
      unit_price: 159.9,
      total: 159.9,
    });
  });

  it('lists_only_rls_visible_quotes_and_applies_platform_display_scope', async () => {
    const query = createQuery({ data: [quoteRow], error: null });
    mocks.from
      .mockReturnValueOnce(query)
      .mockReturnValueOnce(createQuery({ data: [quoteItem], error: null }));

    await listQuotes({ targetCompanyId: 'company-1' });

    expect(query.eq).toHaveBeenCalledWith('company_id', 'company-1');
  });

  it('converts_quote_to_order_using_transactional_rpc', async () => {
    mocks.rpc.mockResolvedValue({
      data: { id: 'order-1', company_id: 'company-1', order_number: 'OS-0001' },
      error: null,
    });
    mocks.from.mockImplementation((table: string) => {
      if (table === 'ServiceOrder') {
        return createQuery({
          data: {
            ...quoteRow,
            id: 'order-1',
            order_number: 'OS-0001',
            from_quote_id: 'quote-1',
            created_by_id: 'admin-1',
            entry_date: null,
            entry_time: null,
            estimated_date: null,
            completion_date: null,
          },
          error: null,
        });
      }
      return createQuery({ data: [], error: null });
    });

    await convertQuote('quote-1');

    expect(mocks.rpc).toHaveBeenCalledWith('convert_quote_to_service_order', {
      p_quote_id: 'quote-1',
    });
  });

  it('rejects_deleting_a_converted_quote', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '55000', message: 'Orçamento convertido não pode ser excluído.' },
    });

    await expect(deleteQuote('quote-1')).rejects.toThrow(
      'Orçamento convertido não pode ser excluído.',
    );
  });
});
