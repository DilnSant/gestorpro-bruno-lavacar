import { supabase } from '../supabase';
import type { Database } from '../database.types';
import {
  applyCompanyFilter,
  ensureNonEmpty,
  throwServiceError,
  type QueryScope,
} from './types';

type VehicleRow = Database['public']['Tables']['Vehicle']['Row'];
type ClientRow = Database['public']['Tables']['Client']['Row'];

export type Vehicle = VehicleRow & {
  client: Pick<ClientRow, 'id' | 'name'> | null;
};

export type VehicleInput = Pick<VehicleRow, 'client_id' | 'plate'> &
  Partial<Pick<VehicleRow, 'brand' | 'model' | 'year' | 'color' | 'porte' | 'km' | 'chassis'>>;

const VEHICLE_COLUMNS =
  'id,company_id,client_id,plate,brand,model,year,color,porte,km,chassis,notes,createdAt,updatedAt';

export async function listVehicleRows(scope?: QueryScope) {
  const query = applyCompanyFilter(
    supabase.from('Vehicle').select(VEHICLE_COLUMNS).order('plate'),
    scope?.targetCompanyId,
  );
  const { data, error } = await query;
  if (error) {
    throwServiceError(error, 'Não foi possível carregar os veículos.');
  }
  return data ?? [];
}

export async function listVehicles(scope?: QueryScope): Promise<Vehicle[]> {
  const veiculos = await listVehicleRows(scope);
  if (veiculos.length === 0) return [];

  const clientIds = [...new Set(veiculos.map((vehicle) => vehicle.client_id))];
  const query = applyCompanyFilter(
    supabase.from('Client').select('id,name').in('id', clientIds),
    scope?.targetCompanyId,
  );
  const { data: clientes, error } = await query;
  if (error) throwServiceError(error, 'Não foi possível carregar os proprietários.');
  const porId = new Map((clientes ?? []).map((client) => [client.id, client]));
  return veiculos.map((vehicle) => ({
    ...vehicle,
    client: porId.get(vehicle.client_id) ?? null,
  }));
}

export async function saveVehicle(
  id: string | null,
  input: VehicleInput,
  targetCompanyId?: string | null,
): Promise<Vehicle> {
  const plate = ensureNonEmpty(input.plate, 'A placa')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!plate) throw new Error('Informe uma placa válida.');
  const payload = {
    client_id: ensureNonEmpty(input.client_id, 'O cliente'),
    plate,
    brand: input.brand?.trim() || null,
    model: input.model?.trim() || null,
    year: input.year ?? null,
    color: input.color?.trim() || null,
    porte: input.porte?.trim() || null,
    km: input.km ?? null,
    chassis: input.chassis?.trim() || null,
    ...(targetCompanyId ? { company_id: targetCompanyId } : {}),
  };

  const query = id
    ? supabase.from('Vehicle').update(payload).eq('id', id)
    : supabase.from('Vehicle').insert(payload);
  const { data, error } = await query.select(VEHICLE_COLUMNS).maybeSingle();
  if (error) {
    throwServiceError(
      error,
      'Não foi possível salvar o veículo.',
      'Já existe um veículo com essa placa.',
    );
  }
  if (!data) throw new Error('Veículo não encontrado ou sem permissão para salvá-lo.');
  return { ...data, client: null };
}

export async function deleteVehicle(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('Vehicle')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) {
    throwServiceError(
      error,
      'Não foi possível excluir o veículo.',
      'Veículos vinculados a ordens de serviço não podem ser excluídos.',
    );
  }
  if (!data) throw new Error('Veículo não encontrado ou sem permissão para excluí-lo.');
}
