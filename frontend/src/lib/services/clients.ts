import { supabase } from '../supabase';
import type { Database } from '../database.types';
import {
  applyCompanyFilter,
  ensureNonEmpty,
  throwServiceError,
  type QueryScope,
} from './types';
import { listVehicleRows } from './vehicles';

type ClientRow = Database['public']['Tables']['Client']['Row'];
type VehicleRow = Database['public']['Tables']['Vehicle']['Row'];

export type ClientVehicle = Pick<
  VehicleRow,
  'id' | 'plate' | 'brand' | 'model' | 'color' | 'porte'
>;

export type Client = ClientRow & { vehicles: ClientVehicle[] };

export type ClientInput = Partial<
  Pick<ClientRow, 'cpf_cnpj' | 'phone' | 'email' | 'address' | 'notes'>
> & {
  name: string;
  vehicle?: {
    plate: string;
    brand?: string | null;
    model?: string | null;
    color?: string | null;
    porte?: string | null;
  };
};

const CLIENT_COLUMNS =
  'id,company_id,name,cpf_cnpj,phone,email,address,notes,createdAt,updatedAt';

async function buscarClientes(scope?: QueryScope) {
  const query = applyCompanyFilter(
    supabase.from('Client').select(CLIENT_COLUMNS).order('name'),
    scope?.targetCompanyId,
  );
  const { data, error } = await query;
  if (error) throwServiceError(error, 'Não foi possível carregar os clientes.');
  return data ?? [];
}

export async function listClients(scope?: QueryScope): Promise<Client[]> {
  const [clientes, veiculos] = await Promise.all([
    buscarClientes(scope),
    listVehicleRows(scope),
  ]);
  const porCliente = new Map<string, ClientVehicle[]>();
  for (const veiculo of veiculos) {
    const lista = porCliente.get(veiculo.client_id) ?? [];
    lista.push({
      id: veiculo.id,
      plate: veiculo.plate,
      brand: veiculo.brand,
      model: veiculo.model,
      color: veiculo.color,
      porte: veiculo.porte,
    });
    porCliente.set(veiculo.client_id, lista);
  }
  return clientes.map((cliente) => ({
    ...cliente,
    vehicles: porCliente.get(cliente.id) ?? [],
  }));
}

export async function saveClient(
  id: string | null,
  input: ClientInput,
  targetCompanyId?: string | null,
): Promise<Client> {
  const name = ensureNonEmpty(input.name, 'O nome do cliente');
  const payload = {
    name,
    cpf_cnpj: input.cpf_cnpj?.trim() || null,
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    address: input.address?.trim() || null,
    notes: input.notes?.trim() || null,
  };

  if (!id) {
    const rpcInput = {
      ...payload,
      ...(input.vehicle ? { vehicle: input.vehicle } : {}),
      ...(targetCompanyId ? { company_id: targetCompanyId } : {}),
    };
    const { data, error } = await supabase.rpc('create_client_with_vehicle', {
      p_input: rpcInput,
    });
    if (error) {
      throwServiceError(
        error,
        'Não foi possível cadastrar o cliente.',
        'Já existe outro cliente com esse CPF ou CNPJ.',
      );
    }
    if (!data) throw new Error('O Supabase não retornou o cliente criado.');
    return { ...data, vehicles: [] };
  }

  const updateQuery = supabase
    .from('Client')
    .update(payload)
    .eq('id', id)
    .select(CLIENT_COLUMNS)
    .maybeSingle();
  const { data, error } = await updateQuery;
  if (error) {
    throwServiceError(
      error,
      'Não foi possível atualizar o cliente.',
      'Já existe outro cliente com esse CPF ou CNPJ.',
    );
  }
  if (!data) throw new Error('Cliente não encontrado ou sem permissão para alterá-lo.');
  return { ...data, vehicles: [] };
}

export async function deleteClient(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('Client')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) {
    throwServiceError(
      error,
      'Não foi possível excluir o cliente.',
      'Clientes com veículos ou ordens vinculadas não podem ser excluídos.',
    );
  }
  if (!data) throw new Error('Cliente não encontrado ou sem permissão para excluí-lo.');
}

export async function importClients(
  rows: ClientInput[],
  targetCompanyId?: string | null,
): Promise<{ imported: number; skipped: number }> {
  let imported = 0;
  let skipped = 0;
  for (const row of rows) {
    if (!row.name.trim()) {
      skipped += 1;
      continue;
    }
    try {
      await saveClient(null, row, targetCompanyId);
      imported += 1;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === '23505' || code === '22023' || code === '23503') {
        skipped += 1;
        continue;
      }
      if (error instanceof Error && error.message.startsWith('Já existe outro cliente')) {
        skipped += 1;
        continue;
      }
      throw error;
    }
  }
  return { imported, skipped };
}
