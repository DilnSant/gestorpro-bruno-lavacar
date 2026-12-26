import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, Droplets, CheckCircle2, Plus, Sparkles } from 'lucide-react';
import { formatarMoeda } from '../lib/format';
import { getDashboardSummary } from '../lib/services/reports';
import { getCompany } from '../lib/services/company';
import { useCompany } from '../context/CompanyContext';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { SkeletonRows } from '../components/Skeleton';

const Dashboard = () => {
  const { user, selectedCompanyId } = useCompany();
  const scope = selectedCompanyId ? { targetCompanyId: selectedCompanyId } : undefined;
  const companyId = selectedCompanyId ?? user?.company_id;
  const { data: activeCompany } = useQuery({
    queryKey: ['company', companyId],
    queryFn: () => getCompany({ targetCompanyId: companyId }),
    enabled: Boolean(companyId),
  });
  const isStaff = user?.role === 'staff';
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', selectedCompanyId],
    queryFn: () => getDashboardSummary(scope),
  });

  const aguardando = (data?.by_status?.pending ?? 0) + (data?.by_status?.waiting_parts ?? 0);
  const emAndamento = data?.by_status?.in_progress ?? 0;
  const finalizadas = (data?.by_status?.completed ?? 0) + (data?.by_status?.delivered ?? 0);
  const companyName = activeCompany?.name ?? user?.company?.name ?? 'Sua empresa';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 m-0">
            {companyName} — Painel Operacional
          </h1>
          <p className="text-sm text-slate-500 mt-1 mb-0">
            Acompanhamento em tempo real da fila, box de lavagem e entregas do dia.
          </p>
        </div>

        <Link
          to="/ordens-servico/new"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm shadow-md transition-colors"
        >
          <Plus size={18} />
          Nova OS
        </Link>
      </div>

      {error && (
        <div className="alert-error">
          {error instanceof Error ? error.message : 'Não foi possível carregar os números.'}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border-0 shadow-lg rounded-lg p-6 border-l-4 border-amber-500 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700 m-0">
              Aguardando na Fila
            </p>
            <p className="text-5xl font-bold text-slate-900 mt-2 mb-0">
              {isLoading ? '…' : aguardando}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-100 text-amber-700">
            <Clock size={28} />
          </div>
        </div>

        <div className="bg-white border-0 shadow-lg rounded-lg p-6 border-l-4 border-sky-500 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-700 m-0">
              Em Lavagem / Box
            </p>
            <p className="text-5xl font-bold text-slate-900 mt-2 mb-0">
              {isLoading ? '…' : emAndamento}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-sky-100 text-sky-700">
            <Droplets size={28} />
          </div>
        </div>

        <div className="bg-white border-0 shadow-lg rounded-lg p-6 border-l-4 border-emerald-500 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 m-0">
              Finalizadas
            </p>
            <p className="text-5xl font-bold text-slate-900 mt-2 mb-0">
              {isLoading ? '…' : finalizadas}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-100 text-emerald-700">
            <CheckCircle2 size={28} />
          </div>
        </div>
      </div>

      <div className="bg-white border-0 shadow-lg rounded-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900 m-0">Últimas Ordens de Serviço</h3>
          <Link
            to="/ordens-servico"
            className="text-sm font-semibold text-emerald-600 hover:text-emerald-700"
          >
            Ver todas →
          </Link>
        </div>

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : !data || data.recent_orders.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={28} />}
            title="Nenhuma ordem de serviço ainda"
            description={`Clique em + Nova OS para registrar o primeiro atendimento da ${companyName}.`}
            action={
              <Link
                to="/ordens-servico/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-neutral-950 font-bold text-sm"
              >
                <Plus size={16} /> Nova OS
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Nº</th>
                  <th className="py-2.5 px-3">Cliente</th>
                  <th className="py-2.5 px-3">Veículo / Placa / Cor</th>
                  <th className="py-2.5 px-3">Responsáveis</th>
                  {!isStaff && <th className="py-2.5 px-3">Valor</th>}
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.slice(0, 5).map((os) => (
                  <tr key={os.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      <Link to={`/ordens-servico/${os.id}`} className="hover:text-emerald-600">
                        {os.order_number}
                      </Link>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-800">{os.client_name}</td>
                    <td className="py-3 px-3 text-slate-600">
                      <span>{os.vehicle_desc || os.vehicle_info}</span>
                      {os.vehicle_plate && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 font-mono text-xs font-semibold text-slate-800">
                          {os.vehicle_plate}
                        </span>
                      )}
                      {os.vehicle_color && (
                        <span className="ml-1.5 text-xs text-slate-400">({os.vehicle_color})</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600 text-xs">
                      {os.responsibles && os.responsibles.length > 0
                        ? os.responsibles.join(', ')
                        : '—'}
                    </td>
                    {!isStaff && (
                      <td className="py-3 px-3 font-bold text-amber-600">
                        {formatarMoeda(os.total_amount)}
                      </td>
                    )}
                    <td className="py-3 px-3">
                      <StatusBadge status={os.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
