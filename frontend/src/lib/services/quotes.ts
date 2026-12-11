import { supabase } from '../supabase';
import type { Database } from '../database.types';
import type { Item } from '../documents';
import { getServiceOrder, type ServiceOrder } from './serviceOrders';
import {
  applyCompanyFilter,
  ensureNonEmpty,
  throwServiceError,
  type QueryScope,
} from './types';

type QuoteRow = Database['public']['Tables']['Quote']['Row'];
type QuoteItemRow = Database['public']['Tables']['QuoteItem']['Row'];

export type QuoteDraft = {
  client_id: string;
  vehicle_id: string;
  status?: string;
  valid_until?: string | null;
  checklist_avarias?: string | null;
  payment_method?: string | null;
  description?: string | null;
  notes?: string | null;
  discount?: number;
  items: Item[];
};

export type Quote = QuoteRow & {
  client_name: string;
  client_phone: string | null;
  vehicle_info: string;
  vehicle_plate: string;
  vehicle_desc: string;
  vehicle_color: string | null;
  vehicle_porte: string | null;
  vehicle_km: number | null;
  discount: number;
  total_amount: number;
  items: Item[];
};

const QUOTE_COLUMNS =
  'id,company_id,quote_number,client_id,vehicle_id,client_name_snapshot,vehicle_plate_snapshot,vehicle_desc_snapshot,client_phone_snapshot,vehicle_color_snapshot,vehicle_porte_snapshot,vehicle_km_snapshot,status,valid_until,checklist_avarias,payment_method,description,notes,labor_total_cents,parts_total_cents,discount_cents,total_amount_cents,converted_to,createdAt,updatedAt';
const ITEM_COLUMNS =
  'id,company_id,quote_id,type,catalog_item_id,description,quantity,unit_price_cents,total_cents,position,createdAt';

function toCents(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} deve ser um valor monetário válido.`);
  }
  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`${label} excede o valor suportado.`);
  }
  return cents;
}

function mapDraft(input: QuoteDraft) {
  if (input.status && !['draft', 'sent', 'approved', 'rejected'].includes(input.status)) {
    throw new Error('Status do orçamento inválido.');
  }
  const items = input.items.map((item, index) => {
    const description = ensureNonEmpty(item.description, `A descrição do item ${index + 1}`);
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      throw new Error(`A quantidade do item ${index + 1} deve ser maior que zero.`);
    }
    return {
      type: item.type,
      catalog_item_id: item.catalog_item_id ?? null,
      description,
      quantity: item.quantity,
      unit_price_cents: toCents(item.unit_price, `O preço do item ${index + 1}`),
      position: index,
    };
  });

  return {
    client_id: ensureNonEmpty(input.client_id, 'O cliente'),
    vehicle_id: ensureNonEmpty(input.vehicle_id, 'O veículo'),
    ...(input.status ? { status: input.status } : {}),
    valid_until: input.valid_until ?? null,
    checklist_avarias: input.checklist_avarias ?? null,
    payment_method: input.payment_method ?? null,
    description: input.description ?? null,
    notes: input.notes ?? null,
    discount_cents: toCents(input.discount ?? 0, 'O desconto'),
    items,
  };
}

function mapItem(item: QuoteItemRow): Item {
  return {
    type: item.type,
    catalog_item_id: item.catalog_item_id,
    description: item.description,
    quantity: item.quantity,
    unit_price: item.unit_price_cents / 100,
    total: item.total_cents / 100,
  };
}

function mapQuote(row: QuoteRow, items: QuoteItemRow[]): Quote {
  return {
    ...row,
    client_name: row.client_name_snapshot,
    client_phone: row.client_phone_snapshot,
    vehicle_info: row.vehicle_desc_snapshot,
    vehicle_plate: row.vehicle_plate_snapshot,
    vehicle_desc: row.vehicle_desc_snapshot,
    vehicle_color: row.vehicle_color_snapshot,
    vehicle_porte: row.vehicle_porte_snapshot,
    vehicle_km: row.vehicle_km_snapshot,
    discount: row.discount_cents / 100,
    total_amount: row.total_amount_cents / 100,
    items: items.sort((a, b) => a.position - b.position).map(mapItem),
  };
}

async function loadItems(quoteIds: string[]) {
  if (quoteIds.length === 0) return [];
  const { data, error } = await supabase
    .from('QuoteItem')
    .select(ITEM_COLUMNS)
    .in('quote_id', quoteIds)
    .order('position');
  if (error) throwServiceError(error, 'Não foi possível carregar os itens do orçamento.');
  return data ?? [];
}

export async function listQuotes(scope?: QueryScope): Promise<Quote[]> {
  const query = applyCompanyFilter(
    supabase.from('Quote').select(QUOTE_COLUMNS).order('createdAt', { ascending: false }),
    scope?.targetCompanyId,
  );
  const { data, error } = await query;
  if (error) throwServiceError(error, 'Não foi possível carregar os orçamentos.');
  const rows = data ?? [];
  const items = await loadItems(rows.map((row) => row.id));
  const itemsByQuote = new Map<string, QuoteItemRow[]>();
  for (const item of items) {
    const list = itemsByQuote.get(item.quote_id) ?? [];
    list.push(item);
    itemsByQuote.set(item.quote_id, list);
  }
  return rows.map((row) => mapQuote(row, itemsByQuote.get(row.id) ?? []));
}

export async function getQuote(id: string): Promise<Quote> {
  const { data: row, error } = await supabase
    .from('Quote')
    .select(QUOTE_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível carregar o orçamento.');
  if (!row) throw new Error('Orçamento não encontrado ou sem permissão para acessá-lo.');
  const items = await loadItems([id]);
  return mapQuote(row, items);
}

export async function saveQuote(
  id: string | null,
  input: QuoteDraft,
  targetCompanyId?: string | null,
): Promise<Quote> {
  const rpc = id ? 'update_quote' : 'create_quote';
  const args = id
    ? { p_id: id, p_input: mapDraft(input) }
    : { p_company_id: targetCompanyId ?? null, p_input: mapDraft(input) };
  const { data, error } = await supabase.rpc(rpc, args);
  if (error) throwServiceError(error, 'Não foi possível salvar o orçamento.');
  if (!data) throw new Error('O Supabase não retornou o orçamento salvo.');
  return getQuote(data.id);
}

export async function deleteQuote(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_quote', { p_id: id });
  if (error) throwServiceError(error, 'Não foi possível excluir o orçamento.');
}

export async function convertQuote(id: string): Promise<ServiceOrder> {
  const { data, error } = await supabase.rpc('convert_quote_to_service_order', {
    p_quote_id: id,
  });
  if (error) throwServiceError(error, 'Não foi possível converter o orçamento em OS.');
  if (!data) throw new Error('O Supabase não retornou a ordem de serviço criada.');
  return getServiceOrder(data.id);
}
