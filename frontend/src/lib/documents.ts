export type Item = {
  type: 'service' | 'part';
  catalog_item_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
};

export function lerItens(value: unknown): Item[] {
  if (Array.isArray(value)) return value as Item[];
  if (typeof value !== 'string' || value.trim() === '') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as Item[]) : [];
  } catch {
    return [];
  }
}
