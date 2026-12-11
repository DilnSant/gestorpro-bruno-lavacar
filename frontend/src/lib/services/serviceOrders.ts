import { supabase } from '../supabase';
import type { Database } from '../database.types';
import type { Item } from '../documents';
import {
  applyCompanyFilter,
  ensureNonEmpty,
  throwServiceError,
  type QueryScope,
} from './types';

type ServiceOrderRow = Database['public']['Tables']['ServiceOrder']['Row'];
type ServiceOrderItemRow = Database['public']['Tables']['ServiceOrderItem']['Row'];

export type ServiceOrderStatus = ServiceOrderRow['status'];
export type ServiceOrderDraft = {
  client_id: string;
  vehicle_id: string;
  status?: string;
  entry_date?: string | null;
  entry_time?: string | null;
  estimated_date?: string | null;
  completion_date?: string | null;
  checklist_avarias?: string | null;
  payment_method?: string | null;
  description?: string | null;
  notes?: string | null;
  discount?: number;
  items: Item[];
  responsible_ids?: string[];
};

export type ServiceOrder = ServiceOrderRow & {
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
  responsibles: { id: string; name: string; role: string }[];
};

const ORDER_COLUMNS =
  'id,company_id,order_number,client_id,vehicle_id,client_name_snapshot,vehicle_plate_snapshot,vehicle_desc_snapshot,client_phone_snapshot,vehicle_color_snapshot,vehicle_porte_snapshot,vehicle_km_snapshot,status,entry_date,entry_time,estimated_date,completion_date,checklist_avarias,payment_method,description,notes,labor_total_cents,parts_total_cents,discount_cents,total_amount_cents,from_quote_id,created_by_id,createdAt,updatedAt';
const ITEM_COLUMNS =
  'id,company_id,service_order_id,type,catalog_item_id,description,quantity,unit_price_cents,total_cents,position,createdAt';
const ORDER_STATUSES: ServiceOrderStatus[] = [
  'pending',
  'in_progress',
  'waiting_parts',
  'completed',
  'delivered',
  'cancelled',
];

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

function mapDraft(input: ServiceOrderDraft) {
  if (input.status && !ORDER_STATUSES.includes(input.status as ServiceOrderStatus)) {
    throw new Error('Status da ordem de serviço inválido.');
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
    entry_date: input.entry_date ?? null,
    entry_time: input.entry_time ?? null,
    estimated_date: input.estimated_date ?? null,
    completion_date: input.completion_date ?? null,
    checklist_avarias: input.checklist_avarias ?? null,
    payment_method: input.payment_method ?? null,
    description: input.description ?? null,
    notes: input.notes ?? null,
    discount_cents: toCents(input.discount ?? 0, 'O desconto'),
    items,
    responsible_ids: [...new Set(input.responsible_ids ?? [])],
  };
}

function mapItem(item: ServiceOrderItemRow): Item {
  return {
    type: item.type,
    catalog_item_id: item.catalog_item_id,
    description: item.description,
    quantity: item.quantity,
    unit_price: item.unit_price_cents / 100,
    total: item.total_cents / 100,
  };
}

function mapOrder(
  row: ServiceOrderRow,
  items: ServiceOrderItemRow[],
  responsibles: { id: string; name: string; role: string }[],
): ServiceOrder {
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
    responsibles,
  };
}

async function loadItems(orderIds: string[]) {
  if (orderIds.length === 0) return [];
  const { data, error } = await supabase
    .from('ServiceOrderItem')
    .select(ITEM_COLUMNS)
    .in('service_order_id', orderIds)
    .order('position');
  if (error) throwServiceError(error, 'Não foi possível carregar os itens da ordem.');
  return data ?? [];
}

async function loadResponsibles(orderIds: string[]) {
  if (orderIds.length === 0) return new Map<string, { id: string; name: string; role: string }[]>();

  const { data: links, error: linkError } = await supabase
    .from('ServiceOrderResponsible')
    .select('service_order_id,team_member_id')
    .in('service_order_id', orderIds);
  if (linkError) throwServiceError(linkError, 'Não foi possível carregar a equipe responsável.');

  const memberIds = [...new Set((links ?? []).map((link) => link.team_member_id))];
  if (memberIds.length === 0) return new Map();
  const { data: members, error: memberError } = await supabase
    .from('TeamMember')
    .select('id,name,role')
    .in('id', memberIds);
  if (memberError) throwServiceError(memberError, 'Não foi possível carregar a equipe responsável.');

  const byId = new Map((members ?? []).map((member) => [member.id, member]));
  const result = new Map<string, { id: string; name: string; role: string }[]>();
  for (const link of links ?? []) {
    const member = byId.get(link.team_member_id);
    if (!member) continue;
    const list = result.get(link.service_order_id) ?? [];
    list.push({ id: member.id, name: member.name, role: member.role });
    result.set(link.service_order_id, list);
  }
  return result;
}

export async function listServiceOrders(scope?: QueryScope): Promise<ServiceOrder[]> {
  const query = applyCompanyFilter(
    supabase.from('ServiceOrder').select(ORDER_COLUMNS).order('createdAt', { ascending: false }),
    scope?.targetCompanyId,
  );
  const { data, error } = await query;
  if (error) throwServiceError(error, 'Não foi possível carregar as ordens de serviço.');
  const rows = data ?? [];
  const ids = rows.map((row) => row.id);
  const [items, responsibles] = await Promise.all([
    loadItems(ids),
    loadResponsibles(ids),
  ]);
  const itemsByOrder = new Map<string, ServiceOrderItemRow[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.service_order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.service_order_id, list);
  }
  return rows.map((row) =>
    mapOrder(row, itemsByOrder.get(row.id) ?? [], responsibles.get(row.id) ?? []),
  );
}

export async function getServiceOrder(id: string): Promise<ServiceOrder> {
  const { data: row, error } = await supabase
    .from('ServiceOrder')
    .select(ORDER_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throwServiceError(error, 'Não foi possível carregar a ordem de serviço.');
  if (!row) throw new Error('Ordem de serviço não encontrada ou sem permissão para acessá-la.');
  const [items, responsibles] = await Promise.all([
    loadItems([id]),
    loadResponsibles([id]),
  ]);
  return mapOrder(row, items, responsibles.get(id) ?? []);
}

export async function createServiceOrder(
  input: ServiceOrderDraft,
  targetCompanyId?: string | null,
): Promise<ServiceOrder> {
  const { data, error } = await supabase.rpc('create_service_order', {
    p_company_id: targetCompanyId ?? null,
    p_input: mapDraft(input),
  });
  if (error) {
    throwServiceError(error, 'Não foi possível criar a ordem de serviço.');
  }
  if (!data) throw new Error('O Supabase não retornou a ordem de serviço criada.');
  return getServiceOrder(data.id);
}

export async function updateServiceOrder(
  id: string,
  input: ServiceOrderDraft,
): Promise<ServiceOrder> {
  const { data, error } = await supabase.rpc('update_service_order', {
    p_id: id,
    p_input: mapDraft(input),
  });
  if (error) throwServiceError(error, 'Não foi possível atualizar a ordem de serviço.');
  if (!data) throw new Error('O Supabase não retornou a ordem de serviço atualizada.');
  return getServiceOrder(data.id);
}

export async function transitionServiceOrder(
  id: string,
  status: ServiceOrderStatus,
): Promise<ServiceOrder> {
  const { data, error } = await supabase.rpc('transition_service_order', {
    p_id: id,
    p_status: status,
  });
  if (error) throwServiceError(error, 'Não foi possível atualizar o status da ordem.');
  if (!data) throw new Error('O Supabase não retornou a ordem de serviço atualizada.');
  return getServiceOrder(data.id);
}

export async function deleteServiceOrder(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_service_order', { p_id: id });
  if (error) throwServiceError(error, 'Não foi possível excluir a ordem de serviço.');
}
