import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, DollarSign, TrendingUp, Wallet } from 'lucide-react';
import { formatarData, formatarMoeda } from '../lib/format';
import { getFinancialReport } from '../lib/services/reports';
import { getCompany } from '../lib/services/company';
import { useCompany } from '../context/CompanyContext';
import { companyIdentityName } from '../lib/companyIdentity';
import EmptyState from '../components/EmptyState';
import { SkeletonRows } from '../components/Skeleton';

const Financial = () => {
  const { user, selectedCompanyId } = useCompany();
  const identityCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const { data: selectedCompany } = useQuery({
    queryKey: ['company', identityCompanyId],
    queryFn: () => getCompany({ targetCompanyId: identityCompanyId }),
    enabled: Boolean(identityCompanyId),
  });
  const identityName = companyIdentityName(user, selectedCompany?.name);
  const scope = selectedCompanyId ? { targetCompanyId: selectedCompanyId } : undefined;
  const { data, isLoading } = useQuery({
    queryKey: ['financial', selectedCompanyId],
    queryFn: () => getFinancialReport(scope),
  });

  const cards = [
    {
      titulo: 'Total Faturado Acumulado',
      valor: formatarMoeda(data?.total_revenue_all_time),
      icone: <Wallet size={24} />,
      cor: 'bg-neutral-950 text-amber-400',
    },
    {
      titulo: 'Faturamento do Mês Atual',
      valor: formatarMoeda(data?.total_revenue_month),
      icone: <DollarSign size={24} />,
      cor: 'bg-emerald-100 text-emerald-700',
    },
    {
      titulo: 'Ordens Finalizadas no Mês',
      valor: String(data?.completed_orders_month ?? 0),
      icone: <CheckCircle2 size={24} />,
      cor: 'bg-sky-100 text-sky-700',
    },
    {
      titulo: 'Ticket Médio',
      valor: formatarMoeda(data?.average_ticket),
      icone: <TrendingUp size={24} />,
      cor: 'bg-amber-100 text-amber-700',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 m-0">Financeiro</h1>
        <p className="text-sm text-slate-500 mt-1 mb-0">
          Visão geral do faturamento acumulado, mensal e ticket médio de {identityName}.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {cards.map((c) => (
          <div
            key={c.titulo}
            className="bg-white border-0 shadow-lg rounded-lg p-5 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-xs font-bold uppercase text-slate-500 m-0">{c.titulo}</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1.5 mb-0">
                {isLoading ? '…' : c.valor}
              </p>
            </div>
            <div className={`p-3 rounded-xl shrink-0 ${c.cor}`}>{c.icone}</div>
          </div>
        ))}
      </div>

      <div className="bg-white border-0 shadow-lg rounded-lg p-6">
        <h3 className="text-base font-bold text-slate-900 mt-0 mb-4">
          Últimas 10 Ordens Finalizadas
        </h3>

        {isLoading ? (
          <SkeletonRows count={5} />
        ) : !data || data.recent_orders.length === 0 ? (
          <EmptyState
            icon={<DollarSign size={28} />}
            title="Nenhuma OS finalizada ainda"
            description="Quando as ordens forem finalizadas, o histórico financeiro aparecerá aqui."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">OS</th>
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3">Cliente</th>
                  <th className="py-2.5 px-3">Veículo / Placa</th>
                  <th className="py-2.5 px-3">Pagamento</th>
                  <th className="py-2.5 px-3 text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.map((o) => (
                  <tr key={o.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                      {o.order_number}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{formatarData(o.date)}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{o.client_name}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {o.vehicle_desc} ({o.vehicle_plate})
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{o.payment_method || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-amber-600">
                      {formatarMoeda(o.total_amount)}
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

export default Financial;
