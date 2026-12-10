import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listCatalogItems,
  saveCatalogItem,
} from '../../src/lib/services/catalog';
import { createQuery } from './queryMock';

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: mocks }));

describe('serviço de catálogo', () => {
  beforeEach(() => vi.clearAllMocks());

  it('maps_catalog_prices_from_integer_cents_to_the_screen_contract', async () => {
    mocks.from.mockReturnValue(createQuery({
      data: [{
        id: 'item-1',
        company_id: 'company-1',
        name: 'Lavagem técnica',
        type: 'servico',
        category: 'Lavagem',
        description: null,
        unit_price_cents: 15990,
        stock_quantity: 0,
        active: true,
      }],
      error: null,
    }));

    const [item] = await listCatalogItems(true);

    expect(item?.unit_price).toBe(159.9);
    expect(item?.unit_price_cents).toBe(15990);
  });

  it('persists_catalog_prices_as_integer_cents', async () => {
    const query = createQuery({
      data: {
        id: 'item-1',
        name: 'Lavagem técnica',
        type: 'servico',
        category: 'Lavagem',
        unit_price_cents: 15990,
        stock_quantity: 0,
        active: true,
      },
      error: null,
    });
    mocks.from.mockReturnValue(query);

    await saveCatalogItem(null, {
      name: 'Lavagem técnica',
      type: 'servico',
      category: 'Lavagem',
      unit_price: 159.9,
      stock_quantity: 0,
      active: true,
    });

    expect(query.insert).toHaveBeenCalledWith(
      expect.objectContaining({ unit_price_cents: 15990 }),
    );
  });
});
