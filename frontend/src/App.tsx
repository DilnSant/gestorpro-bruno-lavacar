import type { ReactElement } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CompanyProvider, useCompany } from './context/CompanyContext';
import Layout from './components/Layout';
import PlatformLayout from './components/PlatformLayout';
import { RoleGuard } from './components/RoleGuard';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Clients from './pages/Clients';
import Vehicles from './pages/Vehicles';
import ServiceOrders from './pages/ServiceOrders';
import ServiceOrderForm from './pages/ServiceOrderForm';
import Quotes from './pages/Quotes';
import QuoteForm from './pages/QuoteForm';
import Notes from './pages/Notes';
import CompanySettings from './pages/CompanySettings';
import AdminPanel from './pages/AdminPanel';
import PlatformOverview from './pages/PlatformOverview';
import AdminCompanyForm from './pages/AdminCompanyForm';
import PlatformUsers from './pages/PlatformUsers';
import PlatformSettings from './pages/PlatformSettings';
import ServicesInventory from './pages/ServicesInventory';
import TeamMembers from './pages/TeamMembers';
import Commissions from './pages/Commissions';
import MonthlyClosing from './pages/MonthlyClosing';
import Financial from './pages/Financial';
import AcceptInvite from './pages/AcceptInvite';
import RequestPasswordReset from './pages/RequestPasswordReset';
import ResetPassword from './pages/ResetPassword';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Um 4xx é resposta do servidor, não falha de rede: repetir só atrasa a
      // mensagem de erro que o usuário precisa ver.
      retry: (tentativa, erro) => {
        const status = (erro as { status?: number })?.status ?? 0;
        if (status >= 400 && status < 500) return false;
        return tentativa < 2;
      },
      refetchOnWindowFocus: false,
    },
  },
});

const Carregando = () => <div style={{ padding: '2rem' }}>Carregando…</div>;

const PrivateRoute = ({ children }: { children: ReactElement }) => {
  const { user, isLoading, selectedCompanyId } = useCompany();
  if (isLoading) return <Carregando />;
  if (!user) return <Navigate to="/login" replace />;

  if (user.role === 'platform_admin' && !selectedCompanyId) {
    return <Navigate to="/admin" replace />;
  }
  if (user.role !== 'platform_admin' && !user.company_id) return <Navigate to="/login" replace />;
  return children;
};

const SetupRedirect = () => {
  const { user, isLoading } = useCompany();
  if (isLoading) return <Carregando />;
  return <Navigate to={!user ? '/login' : user.role === 'platform_admin' ? '/admin' : '/dashboard'} replace />;
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/recuperar-senha" element={<RequestPasswordReset />} />
      <Route path="/redefinir-senha" element={<ResetPassword />} />
      <Route path="/aceitar-convite" element={<AcceptInvite />} />
      <Route path="/setup" element={<SetupRedirect />} />

      <Route
        path="/admin"
        element={
          <RoleGuard allowedRoles={['platform_admin']}>
            <PlatformLayout />
          </RoleGuard>
        }
      >
        <Route index element={<PlatformOverview />} />
        <Route path="empresas" element={<AdminPanel />} />
        <Route path="empresas/nova" element={<AdminCompanyForm />} />
        <Route path="empresas/:companyId/editar" element={<AdminCompanyForm />} />
        <Route path="administradores" element={<PlatformUsers />} />
        <Route path="convites" element={<PlatformUsers invitationsOnly />} />
        <Route path="configuracoes" element={<PlatformSettings />} />
      </Route>

      <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />

        <Route path="ordens-servico" element={<ServiceOrders />} />
        <Route path="ordens-servico/new" element={<ServiceOrderForm />} />
        <Route path="ordens-servico/:id" element={<ServiceOrderForm />} />
        <Route path="service-orders" element={<ServiceOrders />} />
        <Route path="service-orders/new" element={<ServiceOrderForm />} />
        <Route path="service-orders/:id" element={<ServiceOrderForm />} />

        <Route
          path="orcamentos"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <Quotes />
            </RoleGuard>
          }
        />
        <Route
          path="orcamentos/new"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <QuoteForm />
            </RoleGuard>
          }
        />
        <Route
          path="orcamentos/:id"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <QuoteForm />
            </RoleGuard>
          }
        />
        <Route
          path="quotes"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <Quotes />
            </RoleGuard>
          }
        />
        <Route
          path="quotes/new"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <QuoteForm />
            </RoleGuard>
          }
        />
        <Route
          path="quotes/:id"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <QuoteForm />
            </RoleGuard>
          }
        />

        <Route path="servicos-estoque" element={<ServicesInventory />} />
        <Route path="clientes" element={<Clients />} />
        <Route path="clients" element={<Clients />} />
        <Route path="vehicles" element={<Vehicles />} />
        <Route
          path="responsaveis"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <TeamMembers />
            </RoleGuard>
          }
        />
        <Route
          path="comissoes"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <Commissions />
            </RoleGuard>
          }
        />
        <Route
          path="fechamento-mensal"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <MonthlyClosing />
            </RoleGuard>
          }
        />
        <Route
          path="financeiro"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <Financial />
            </RoleGuard>
          }
        />
        <Route
          path="notes"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <Notes />
            </RoleGuard>
          }
        />
        <Route
          path="configuracoes"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <CompanySettings />
            </RoleGuard>
          }
        />
        <Route
          path="settings"
          element={
            <RoleGuard allowedRoles={['platform_admin', 'company_admin']}>
              <CompanySettings />
            </RoleGuard>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <CompanyProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </CompanyProvider>
    </QueryClientProvider>
  );
}

export default App;
