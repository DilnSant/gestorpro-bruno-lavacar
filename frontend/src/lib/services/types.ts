export type QueryScope = {
  targetCompanyId?: string | null;
};

export function throwServiceError(
  error: { code?: string; message: string },
  fallback: string,
  duplicateMessage?: string,
): never {
  if (error.code === '23505' && duplicateMessage) {
    throw new Error(duplicateMessage);
  }
  if (error.code === '42501' || error.message.toLowerCase().includes('row-level security')) {
    throw new Error('Você não tem permissão para realizar esta operação.');
  }
  if (error.code === '23503') {
    throw new Error('O registro relacionado não foi encontrado nesta empresa.');
  }
  throw new Error(error.message || fallback);
}

export function ensureNonEmpty(value: string, field: string) {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${field} é obrigatório.`);
  return normalized;
}

export function applyCompanyFilter<T extends { eq: (column: string, value: string) => T }>(
  query: T,
  targetCompanyId?: string | null,
) {
  return targetCompanyId ? query.eq('company_id', targetCompanyId) : query;
}
