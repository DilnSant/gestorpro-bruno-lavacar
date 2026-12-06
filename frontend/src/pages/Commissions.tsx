import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer, Percent } from 'lucide-react';
import { api, formatarData, formatarMoeda, type TeamMember } from '../lib/api';
import PrintHeaderA4 from '../components/PrintHeaderA4';
import EmptyState from '../components/EmptyState';
import { SkeletonRows } from '../components/Skeleton';

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

type RespostaComissoes = {
  month: number;
  year: number;
  responsible: TeamMember | null;
  orders_count: number;
  total_revenue: number;
  total_commission: number;
  orders: {
    id: string;
    order_number: string;
    client_name: string;
    vehicle_plate: string;
    vehicle_desc: string;
    date: string;
    total_amount: number;
    commission_amount: number;
  }[];
};

const Commissions = () => {
  const agora = new Date();
  const [teamMemberId, setTeamMemberId] = useState('');
  const [month, setMonth] = useState(agora.getMonth() + 1);
  const [year, setYear] = useState(agora.getFullYear());

  const { data: equipe = [] } = useQuery({
    queryKey: ['team', 'active'],
    queryFn: () => api.get<TeamMember[]>('/api/team?active=true'),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['commissions', teamMemberId, month, year],
    queryFn: () =>
      api.get<RespostaComissoes>(
        `/api/reports/commissions?teamMemberId=${teamMemberId}&month=${month}&year=${year}`,
      ),
  });

  const tituloPeriodo = `${MESES[month - 1]} / ${year}`;

  return (
    <>
      <div className="no-print space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 m-0">Comissões da Equipe</h1>
            <p className="text-sm text-slate-500 mt-1 mb-0">
              Cálculo de comissão sobre OS finalizadas por responsável e período.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-emerald-400 font-bold text-sm"
          >
            <Printer size={18} /> Imprimir Relatório A4
          </button>
        </div>

        <div className="bg-white border-0 shadow-lg rounded-lg p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Responsável Ativo
              </label>
              <select
                value={teamMemberId}
                onChange={(e) => setTeamMemberId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              >
                <option value="">Todos os responsáveis</option>
                {equipe.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role} — {m.commission_percent}%)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Mês</label>
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              >
                {MESES.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Ano</label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || agora.getFullYear())}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs font-bold uppercase text-slate-500 m-0">OS Finalizadas</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1 mb-0">
                {data?.orders_count ?? 0}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs font-bold uppercase text-slate-500 m-0">Faturamento Gerado</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1 mb-0">
                {formatarMoeda(data?.total_revenue)}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200">
              <p className="text-xs font-bold uppercase text-emerald-800 m-0">
                Comissão ({data?.responsible ? `${data.responsible.commission_percent}%` : 'Selecione um responsável'})
              </p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1 mb-0">
                {formatarMoeda(data?.total_commission)}
              </p>
            </div>
          </div>

          {isLoading ? (
            <SkeletonRows count={4} />
          ) : !data || data.orders.length === 0 ? (
            <EmptyState
              icon={<Percent size={28} />}
              title="Nenhuma OS finalizada no período"
              description="Altere o mês, ano ou responsável para consultar outro período."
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
                    <th className="py-2.5 px-3 text-right">Valor OS</th>
                    <th className="py-2.5 px-3 text-right">Comissão</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders.map((o) => (
                    <tr key={o.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-3 font-mono font-bold">{o.order_number}</td>
                      <td className="py-2.5 px-3">{formatarData(o.date)}</td>
                      <td className="py-2.5 px-3">{o.client_name}</td>
                      <td className="py-2.5 px-3">
                        {o.vehicle_desc} ({o.vehicle_plate})
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">
                        {formatarMoeda(o.total_amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-600">
                        {formatarMoeda(o.commission_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Layout de Impressão A4 */}
      <div className="print-only text-black text-xs">
        <PrintHeaderA4
          tituloDocumento="Relatório de Comissões"
          subtitulo={`Período: ${tituloPeriodo}`}
        />
        <p className="mb-3">
          <strong>Responsável:</strong>{' '}
          {data?.responsible
            ? `${data.responsible.name} (${data.responsible.role} — ${data.responsible.commission_percent}%)`
            : 'Todos'}
        </p>
        <table className="w-full border-collapse mb-4">
          <thead>
            <tr className="bg-neutral-900 text-white text-left">
              <th className="p-2 border border-neutral-800">OS</th>
              <th className="p-2 border border-neutral-800">Data</th>
              <th className="p-2 border border-neutral-800">Cliente</th>
              <th className="p-2 border border-neutral-800">Veículo</th>
              <th className="p-2 border border-neutral-800 text-right">Valor OS</th>
              <th className="p-2 border border-neutral-800 text-right">Comissão</th>
            </tr>
          </thead>
          <tbody>
            {(data?.orders ?? []).map((o) => (
              <tr key={o.id}>
                <td className="p-2 border border-slate-300 font-mono">{o.order_number}</td>
                <td className="p-2 border border-slate-300">{formatarData(o.date)}</td>
                <td className="p-2 border border-slate-300">{o.client_name}</td>
                <td className="p-2 border border-slate-300">
                  {o.vehicle_desc} ({o.vehicle_plate})
                </td>
                <td className="p-2 border border-slate-300 text-right">
                  {formatarMoeda(o.total_amount)}
                </td>
                <td className="p-2 border border-slate-300 text-right font-bold">
                  {formatarMoeda(o.commission_amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="text-right font-bold text-sm">
          Faturamento: {formatarMoeda(data?.total_revenue)} | Total Comissão:{' '}
          {formatarMoeda(data?.total_commission)}
        </div>
      </div>
    </>
  );
};

export default Commissions;
