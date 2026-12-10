import { supabase } from '../supabase';
import type { Database } from '../database.types';
import { getCurrentProfile, requireRoles, throwServiceError } from './types';

type CompanyRow = Database['public']['Tables']['Company']['Row'];

export type AdminCompany = Pick<
  CompanyRow,
  'id' | 'name' | 'logo_url' | 'primary_color' | 'phone' | 'email' | 'cnpj' | 'createdAt'
> & {
  stats: { clients: number; vehicles: number; serviceOrders: number; quotes: number };
};

const COMPANY_COLUMNS = 'id,name,logo_url,primary_color,phone,email,cnpj,createdAt';

async function countForCompany(
  table: 'Client' | 'Vehicle' | 'ServiceOrder' | 'Quote',
  companyId: string,
) {
  const { count, error } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId);
  if (error) throwServiceError(error, 'Não foi possível calcular os indicadores da empresa.');
  return count ?? 0;
}

export async function listAdminCompanies(): Promise<AdminCompany[]> {
  const profile = await getCurrentProfile();
  requireRoles(profile, ['platform_admin'], 'Acesso restrito à administração da plataforma.');

  const { data, error } = await supabase
    .from('Company')
    .select(COMPANY_COLUMNS)
    .order('name');
  if (error) throwServiceError(error, 'Não foi possível carregar as empresas da plataforma.');

  return Promise.all(
    (data ?? []).map(async (company) => {
      const [clients, vehicles, serviceOrders, quotes] = await Promise.all([
        countForCompany('Client', company.id),
        countForCompany('Vehicle', company.id),
        countForCompany('ServiceOrder', company.id),
        countForCompany('Quote', company.id),
      ]);
      return {
        ...company,
        stats: { clients, vehicles, serviceOrders, quotes },
      };
    }),
  );
}
