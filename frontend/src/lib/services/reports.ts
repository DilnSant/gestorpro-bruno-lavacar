import { supabase } from '../supabase';
import type { Database } from '../database.types';
import {
  companyIdForScope,
  getCurrentProfile,
  throwServiceError,
  type QueryScope,
} from './types';
import type { TeamMemberRow } from './team';
import { listTeamMembers } from './team';

type ServiceOrderRow = Database['public']['Tables']['ServiceOrder']['Row'];
type ServiceOrderStatus = ServiceOrderRow['status'];
type ReportOrder = Pick<
  ServiceOrderRow,
  | 'id'
  | 'company_id'
  | 'order_number'
  | 'status'
  | 'completion_date'
  | 'entry_date'
  | 'createdAt'
  | 'client_name_snapshot'
  | 'vehicle_plate_snapshot'
  | 'vehicle_desc_snapshot'
  | 'vehicle_color_snapshot'
  | 'payment_method'
  | 'total_amount_cents'
>;
type ReportOrderWithoutAmount = Omit<ReportOrder, 'total_amount_cents'>;

const FINAL_STATUSES: ServiceOrderStatus[] = ['completed', 'delivered'];
const ALL_STATUSES: ServiceOrderStatus[] = [
  'pending',
  'in_progress',
  'waiting_parts',
  'completed',
  'delivered',
  'cancelled',
];
const PAGE_SIZE = 1000;
const REPORT_ORDER_COLUMNS =
  'id,company_id,order_number,status,completion_date,entry_date,createdAt,client_name_snapshot,vehicle_plate_snapshot,vehicle_desc_snapshot,vehicle_color_snapshot,payment_method,total_amount_cents';
const STAFF_DASHBOARD_COLUMNS =
  'id,company_id,order_number,status,completion_date,entry_date,createdAt,client_name_snapshot,vehicle_plate_snapshot,vehicle_desc_snapshot,vehicle_color_snapshot,payment_method';

export type ReportOrderView = {
  id: string;
  order_number: string;
  client_name: string;
  vehicle_plate: string;
  vehicle_desc: string;
  payment_method: string | null;
  status: ServiceOrderStatus;
  date: string;
  total_amount: number;
  responsibles: string[];
};

export type MonthlyClosingReport = {
  month: number;
  year: number;
  orders_count: number;
  total_revenue: number;
  average_ticket: number;
  orders: ReportOrderView[];
};

export type CommissionsReport = {
  month: number;
  year: number;
  responsible: TeamMemberRow | null;
  orders_count: number;
  total_revenue: number;
  total_commission: number;
  orders: (ReportOrderView & { commission_amount: number })[];
};

export type FinancialReport = {
  total_revenue_all_time: number;
  total_revenue_month: number;
  completed_orders_month: number;
  average_ticket: number;
  recent_orders: ReportOrderView[];
};

export type DashboardSummary = {
  open_orders: number;
  completed_this_month: number;
  total_clients: number;
  by_status: Record<string, number>;
  recent_orders: {
    id: string;
    order_number: string;
    client_name: string;
    vehicle_info: string;
    vehicle_plate: string;
    vehicle_desc: string;
    vehicle_color: string | null;
    responsibles: string[];
    status: ServiceOrderStatus;
    entry_date: string | null;
    total_amount?: number;
  }[];
};

function assertAdministrator(role: string): asserts role is 'platform_admin' | 'company_admin' {
  if (role !== 'platform_admin' && role !== 'company_admin') {
    throw new Error('Relatórios estão disponíveis apenas para administradores.');
  }
}

function monthRange(month: number, year: number) {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('O mês informado é inválido.');
  }
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new Error('O ano informado é inválido.');
  }
  const start = new Date(year, month - 1, 1).toISOString();
  const end = new Date(year, month, 1).toISOString();
  return { start, end };
}

function dateForOrder(order: Pick<ReportOrder, 'completion_date' | 'entry_date' | 'createdAt'>) {
  return order.completion_date ?? order.entry_date ?? order.createdAt;
}

function inRange(date: string, start: string, end: string) {
  const timestamp = new Date(date).getTime();
  return timestamp >= new Date(start).getTime() && timestamp < new Date(end).getTime();
}

async function loadFinalizedOrders(
  companyId?: string,
  range?: { start: string; end: string },
): Promise<ReportOrder[]> {
  const rows: ReportOrder[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = supabase
      .from('ServiceOrder')
      .select(REPORT_ORDER_COLUMNS)
      .in('status', FINAL_STATUSES)
      .order('createdAt', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);
    if (companyId) query = query.eq('company_id', companyId);
    if (range) {
      query = query.or(
        `and(completion_date.gte.${range.start},completion_date.lt.${range.end}),and(completion_date.is.null,entry_date.gte.${range.start},entry_date.lt.${range.end}),and(completion_date.is.null,entry_date.is.null,createdAt.gte.${range.start},createdAt.lt.${range.end})`,
      );
    }

    const { data, error } = await query;
    if (error) throwServiceError(error, 'Não foi possível carregar as ordens do relatório.');
    const page = (data ?? []) as ReportOrder[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

async function loadResponsibles(
  orders: Pick<ReportOrder, 'id'>[],
  companyId?: string,
): Promise<Map<string, { id: string; name: string; role: string; commission_percent: number }[]>> {
  const byOrder = new Map<
    string,
    { id: string; name: string; role: string; commission_percent: number }[]
  >();
  if (orders.length === 0) return byOrder;

  const orderIds = orders.map((order) => order.id);
  let linkQuery = supabase
    .from('ServiceOrderResponsible')
    .select('service_order_id,team_member_id,company_id')
    .in('service_order_id', orderIds);
  if (companyId) linkQuery = linkQuery.eq('company_id', companyId);
  const { data: links, error: linkError } = await linkQuery;
  if (linkError) throwServiceError(linkError, 'Não foi possível carregar os responsáveis.');
  const memberIds = [...new Set((links ?? []).map((link) => link.team_member_id))];
  if (memberIds.length === 0) return byOrder;

  let memberQuery = supabase
    .from('TeamMember')
    .select('id,name,role,commission_percent')
    .in('id', memberIds);
  if (companyId) memberQuery = memberQuery.eq('company_id', companyId);
  const { data: members, error: memberError } = await memberQuery;
  if (memberError) throwServiceError(memberError, 'Não foi possível carregar os responsáveis.');
  const byId = new Map((members ?? []).map((member) => [member.id, member]));

  for (const link of links ?? []) {
    const member = byId.get(link.team_member_id);
    if (!member) continue;
    const responsible = byOrder.get(link.service_order_id) ?? [];
    responsible.push(member);
    byOrder.set(link.service_order_id, responsible);
  }
  return byOrder;
}

function toReportOrder(
  order: ReportOrder,
  responsibles: Map<string, { id: string; name: string }[]>,
): ReportOrderView {
  return {
    id: order.id,
    order_number: order.order_number,
    client_name: order.client_name_snapshot,
    vehicle_plate: order.vehicle_plate_snapshot,
    vehicle_desc: order.vehicle_desc_snapshot,
    payment_method: order.payment_method,
    status: order.status,
    date: dateForOrder(order),
    total_amount: order.total_amount_cents / 100,
    responsibles: (responsibles.get(order.id) ?? []).map((responsible) => responsible.name),
  };
}

async function reportCompanyId(scope?: QueryScope) {
  const profile = await getCurrentProfile();
  assertAdministrator(profile.role);
  return companyIdForScope(profile, scope);
}

export async function getMonthlyClosing(
  month: number,
  year: number,
  scope?: QueryScope,
): Promise<MonthlyClosingReport> {
  const companyId = await reportCompanyId(scope);
  const range = monthRange(month, year);
  const orders = await loadFinalizedOrders(companyId, range);
  const responsibles = await loadResponsibles(orders, companyId);
  const totalCents = orders.reduce((total, order) => total + order.total_amount_cents, 0);

  return {
    month,
    year,
    orders_count: orders.length,
    total_revenue: totalCents / 100,
    average_ticket: orders.length ? Math.round(totalCents / orders.length) / 100 : 0,
    orders: orders.map((order) => toReportOrder(order, responsibles)),
  };
}

export async function getCommissions(
  month: number,
  year: number,
  teamMemberId: string,
  scope?: QueryScope,
): Promise<CommissionsReport> {
  const companyId = await reportCompanyId(scope);
  const range = monthRange(month, year);
  const team = await listTeamMembers({ targetCompanyId: companyId });
  const responsible = teamMemberId
    ? team.find((member) => member.id === teamMemberId) ?? null
    : null;
  if (teamMemberId && !responsible) throw new Error('Responsável não encontrado nesta empresa.');

  const orders = await loadFinalizedOrders(companyId, range);
  const responsibles = await loadResponsibles(orders, companyId);
  const matchingOrders = responsible
    ? orders.filter((order) =>
        (responsibles.get(order.id) ?? []).some((member) => member.id === responsible.id),
      )
    : orders;
  const totalCents = matchingOrders.reduce((total, order) => total + order.total_amount_cents, 0);
  const percent = responsible?.commission_percent ?? 0;

  return {
    month,
    year,
    responsible,
    orders_count: matchingOrders.length,
    total_revenue: totalCents / 100,
    total_commission: Math.round((totalCents * percent) / 100) / 100,
    orders: matchingOrders.map((order) => ({
      ...toReportOrder(order, responsibles),
      commission_amount: Math.round((order.total_amount_cents * percent) / 100) / 100,
    })),
  };
}

export async function getFinancialReport(scope?: QueryScope): Promise<FinancialReport> {
  const companyId = await reportCompanyId(scope);
  const now = new Date();
  const range = monthRange(now.getMonth() + 1, now.getFullYear());
  const orders = await loadFinalizedOrders(companyId);
  const thisMonth = orders.filter((order) => inRange(dateForOrder(order), range.start, range.end));
  const recentOrders = orders.slice(0, 10);
  const responsibles = await loadResponsibles(recentOrders, companyId);
  const totalCents = orders.reduce((total, order) => total + order.total_amount_cents, 0);
  const monthCents = thisMonth.reduce((total, order) => total + order.total_amount_cents, 0);

  return {
    total_revenue_all_time: totalCents / 100,
    total_revenue_month: monthCents / 100,
    completed_orders_month: thisMonth.length,
    average_ticket: orders.length ? Math.round(totalCents / orders.length) / 100 : 0,
    recent_orders: recentOrders.map((order) => toReportOrder(order, responsibles)),
  };
}

export async function getDashboardSummary(scope?: QueryScope): Promise<DashboardSummary> {
  const profile = await getCurrentProfile();
  const companyId = companyIdForScope(profile, scope);
  const isStaff = profile.role === 'staff';
  const statuses = await Promise.all(
    ALL_STATUSES.map(async (status) => {
      const { count, error } = await supabase
        .from('ServiceOrder')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('status', status);
      if (error) throwServiceError(error, 'Não foi possível carregar o painel.');
      return [status, count ?? 0] as const;
    }),
  );
  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  let completedQuery = supabase
    .from('ServiceOrder')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId)
    .in('status', FINAL_STATUSES)
    .gte('completion_date', startOfMonth);
  const [completedResult, clientsResult] = await Promise.all([
    completedQuery,
    supabase
      .from('Client')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', companyId),
  ]);
  if (completedResult.error) {
    throwServiceError(completedResult.error, 'Não foi possível carregar o painel.');
  }
  if (clientsResult.error) throwServiceError(clientsResult.error, 'Não foi possível contar os clientes.');

  let recent: (ReportOrder | ReportOrderWithoutAmount)[];
  if (isStaff) {
    const { data, error } = await supabase
      .from('ServiceOrder')
      .select(STAFF_DASHBOARD_COLUMNS)
      .eq('company_id', companyId)
      .order('createdAt', { ascending: false })
      .limit(5);
    if (error) throwServiceError(error, 'Não foi possível carregar as últimas ordens.');
    recent = data ?? [];
  } else {
    const { data, error } = await supabase
      .from('ServiceOrder')
      .select(REPORT_ORDER_COLUMNS)
      .eq('company_id', companyId)
      .order('createdAt', { ascending: false })
      .limit(5);
    if (error) throwServiceError(error, 'Não foi possível carregar as últimas ordens.');
    recent = data ?? [];
  }
  const responsibles: Map<
    string,
    { id: string; name: string; role: string; commission_percent: number }[]
  > = isStaff ? new Map() : await loadResponsibles(recent, companyId);
  const byStatus = Object.fromEntries(statuses);

  return {
    open_orders: (byStatus.pending ?? 0) + (byStatus.in_progress ?? 0) + (byStatus.waiting_parts ?? 0),
    completed_this_month: completedResult.count ?? 0,
    total_clients: clientsResult.count ?? 0,
    by_status: byStatus,
    recent_orders: recent.map((order) => ({
      id: order.id,
      order_number: order.order_number,
      client_name: order.client_name_snapshot,
      vehicle_info: `${order.vehicle_plate_snapshot} - ${order.vehicle_desc_snapshot}`,
      vehicle_plate: order.vehicle_plate_snapshot,
      vehicle_desc: order.vehicle_desc_snapshot,
      vehicle_color: order.vehicle_color_snapshot,
      responsibles: responsibles.get(order.id)?.map((item) => item.name) ?? [],
      status: order.status,
      entry_date: order.entry_date,
      ...('total_amount_cents' in order ? { total_amount: order.total_amount_cents / 100 } : {}),
    })),
  };
}
