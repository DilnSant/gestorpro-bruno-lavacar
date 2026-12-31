import type { Usuario } from '../context/CompanyContext';

export function companyIdentityName(
  user: Pick<Usuario, 'role' | 'company'> | null | undefined,
  selectedCompanyName?: string | null,
) {
  if (user?.role === 'platform_admin') return selectedCompanyName?.trim() || 'GestorPro';
  return user?.company?.name?.trim() || 'sua empresa';
}
