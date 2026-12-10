import { Navigate } from 'react-router-dom';
import { useCompany } from '../context/CompanyContext';

const CompanySetup = () => {
  const { user, isLoading } = useCompany();

  if (isLoading) return <div style={{ padding: '2rem' }}>Carregando…</div>;
  return <Navigate to={!user ? '/login' : user.role === 'platform_admin' ? '/admin' : '/dashboard'} replace />;
};

export default CompanySetup;
