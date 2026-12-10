import { supabase } from '../supabase';
import type { Database } from '../database.types';
import {
  applyCompanyFilter,
  ensureNonEmpty,
  throwServiceError,
  type QueryScope,
} from './types';

type CatalogRow = Database['public']['Tables']['CatalogItem']['Row'];

export type CatalogItem = CatalogRow & { unit_price: number };
export type CatalogItemInput = Pick<CatalogRow, 'name' | 'type' | 'category'> &
  Partial<
    Pick<CatalogRow, 'description' | 'unit_price_cents' | 'stock_quantity' | 'active'>
  > & {
    unit_price?: number;
  };

const CATALOG_COLUMNS =
  'id,company_id,name,type,category,description,unit_price_cents,stock_quantity,active,createdAt,updatedAt';

function mapCatalogItem(row: CatalogRow): CatalogItem {
  return { ...row, unit_price: row.unit_price_cents / 100 };
}

function toCents(input: CatalogItemInput) {
  const cents = input.unit_price_cents ?? Math.round((input.unit_price ?? 0) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error('O valor do item deve ser um valor monetário válido.');
  }
  return cents;
}

export async function listCatalogItems(
  activeOnly = false,
  scope?: QueryScope,
): Promise<CatalogItem[]> {
  let query = applyCompanyFilter(
    supabase.from('CatalogItem').select(CATALOG_COLUMNS).order('name'),
    scope?.targetCompanyId,
  );
  if (activeOnly) query = query.eq('active', true);
  const { data, error } = await query;
  if (error) throwServiceError(error, 'Não foi possível carregar o catálogo.');
  return (data ?? []).map(mapCatalogItem);
}

export async function saveCatalogItem(
  id: string | null,
  input: CatalogItemInput,
  targetCompanyId?: string | null,
): Promise<CatalogItem> {
  const payload = {
    name: ensureNonEmpty(input.name, 'O nome do item'),
    type: input.type,
    category: ensureNonEmpty(input.category, 'A categoria'),
    description: input.description?.trim() || null,
    unit_price_cents: toCents(input),
    stock_quantity: input.stock_quantity ?? 0,
    active: input.active ?? true,
    ...(targetCompanyId ? { company_id: targetCompanyId } : {}),
  };

  const query = id
    ? supabase.from('CatalogItem').update(payload).eq('id', id)
    : supabase.from('CatalogItem').insert(payload);
  const { data, error } = await query.select(CATALOG_COLUMNS).maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível salvar o item do catálogo.');
  if (!data) throw new Error('Item não encontrado ou sem permissão para salvá-lo.');
  return mapCatalogItem(data);
}

export async function deleteCatalogItem(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('CatalogItem')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível remover o item do catálogo.');
  if (!data) throw new Error('Item não encontrado ou sem permissão para removê-lo.');
}
