import type { ReactElement } from 'react';
import { Navigate } from 'react-router-dom';
import { useCompany, type AppRole } from '../context/CompanyContext';

export function RoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: readonly AppRole[];
  children: ReactElement;
}) {
  const { user, isLoading } = useCompany();

  if (isLoading) return <div style={{ padding: '2rem' }}>Carregando…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'platform_admin' && !user.company_id) {
    return <Navigate to="/login" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={user.role === 'platform_admin' ? '/admin' : '/dashboard'} replace />;
  }
  return children;
}
