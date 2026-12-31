import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, FileText, MessageCircle, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { lerItens } from '../lib/documents';
import { formatarData, formatarMoeda, whatsappUrl } from '../lib/format';
import {
  deleteServiceOrder,
  listServiceOrders,
  transitionServiceOrder,
  type ServiceOrder,
  type ServiceOrderStatus,
} from '../lib/services/serviceOrders';
import { getCompany } from '../lib/services/company';
import { useCompany } from '../context/CompanyContext';
import { companyIdentityName } from '../lib/companyIdentity';
import StatusBadge, { rotuloStatus } from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { SkeletonRows } from '../components/Skeleton';
import DocumentPrintA4, { type DocumentoImprimivel } from '../components/DocumentPrintA4';

type Ordem = ServiceOrder;

const FILTROS_STATUS = [
  { key: 'todas', label: 'Todas' },
  { key: 'pending', label: 'Aguardando' },
  { key: 'in_progress', label: 'Em andamento' },
  { key: 'completed', label: 'Finalizada' },
];

const TRANSICOES: Record<ServiceOrderStatus, ServiceOrderStatus[]> = {
  pending: ['pending', 'in_progress', 'cancelled'],
  in_progress: ['in_progress', 'waiting_parts', 'completed', 'cancelled'],
  waiting_parts: ['waiting_parts', 'in_progress', 'completed', 'cancelled'],
  completed: ['completed', 'delivered'],
  delivered: ['delivered'],
  cancelled: ['cancelled'],
};

const ROTULOS_STATUS: Record<ServiceOrderStatus, string> = {
  pending: 'Aguardando (Na Fila)',
  in_progress: 'Em andamento (No Box)',
  waiting_parts: 'Aguardando peças',
  completed: 'Finalizada (Pronto)',
  delivered: 'Finalizada (Entregue)',
  cancelled: 'Cancelada',
};

const ServiceOrders = () => {
  const queryClient = useQueryClient();
  const { user, selectedCompanyId } = useCompany();
  const identityCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const { data: selectedCompany } = useQuery({
    queryKey: ['company', identityCompanyId],
    queryFn: () => getCompany({ targetCompanyId: identityCompanyId }),
    enabled: Boolean(identityCompanyId),
  });
  const identityName = companyIdentityName(user, selectedCompany?.name);
  const podeGerenciar = user?.role !== 'staff';
  const targetCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('todas');
  const [erro, setErro] = useState('');
  const [paraImprimir, setParaImprimir] = useState<DocumentoImprimivel | null>(null);

  const { data: ordens = [], isLoading } = useQuery({
    queryKey: ['service-orders', targetCompanyId],
    queryFn: () => listServiceOrders({ targetCompanyId }),
  });

  const excluir = useMutation({
    mutationFn: deleteServiceOrder,
    onSuccess: () => {
      setErro('');
      queryClient.invalidateQueries({ queryKey: ['service-orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível excluir.'),
  });

  const mudarStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ServiceOrderStatus }) =>
      transitionServiceOrder(id, status),
    onSuccess: () => {
      setErro('');
      queryClient.invalidateQueries({ queryKey: ['service-orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível atualizar o status.'),
  });

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return ordens.filter((os) => {
      if (filtroStatus === 'pending' && os.status !== 'pending' && os.status !== 'waiting_parts') {
        return false;
      }
      if (filtroStatus === 'in_progress' && os.status !== 'in_progress') {
        return false;
      }
      if (filtroStatus === 'completed' && os.status !== 'completed' && os.status !== 'delivered') {
        return false;
      }
      if (!q) return true;
      return (
        os.order_number.toLowerCase().includes(q) ||
        os.client_name.toLowerCase().includes(q) ||
        os.vehicle_plate.toLowerCase().includes(q) ||
        os.vehicle_info.toLowerCase().includes(q)
      );
    });
  }, [ordens, busca, filtroStatus]);

  const imprimir = (os: Ordem) => {
    setParaImprimir({
      tipo: 'OS',
      numero: os.order_number,
      status: os.status,
      data: os.entry_date,
      hora_entrada: os.entry_time,
      previsao: os.estimated_date,
      client_name: os.client_name,
      client_phone: os.client_phone,
      vehicle_plate: os.vehicle_plate,
      vehicle_desc: os.vehicle_desc || os.vehicle_info,
      vehicle_color: os.vehicle_color,
      vehicle_porte: os.vehicle_porte,
      vehicle_km: os.vehicle_km,
      checklist_avarias: os.checklist_avarias,
      payment_method: os.payment_method,
      description: os.description,
      notes: os.notes,
      items: lerItens(os.items),
      discount: os.discount ?? 0,
      total_amount: os.total_amount,
      responsibles: os.responsibles,
    });
    setTimeout(() => window.print(), 80);
  };

  return (
    <>
      <div className="no-print space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 m-0">Ordens de Serviço</h1>
            <p className="text-sm text-slate-500 mt-1 mb-0">
              Controle de fila, lavagem, detalhamento, entrega e faturamento.
            </p>
          </div>
          <Link
            to="/ordens-servico/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm shadow-sm transition-colors"
          >
            <Plus size={18} /> Nova OS
          </Link>
        </div>

        {erro && <div className="alert-error">{erro}</div>}

        <div className="bg-white border-0 shadow-lg rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por cliente, placa ou veículo…"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FILTROS_STATUS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFiltroStatus(f.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    filtroStatus === f.key
                      ? 'bg-neutral-950 text-emerald-400 border-neutral-950'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <SkeletonRows count={4} />
          ) : filtradas.length === 0 ? (
            <EmptyState
              icon={<FileText size={28} />}
              title="Nenhuma ordem de serviço encontrada"
              description="Crie uma nova ordem de serviço ou ajuste os filtros de busca."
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
                    <th className="py-2.5 px-3">Veículo / Placa / Porte</th>
                    <th className="py-2.5 px-3">Data</th>
                    <th className="py-2.5 px-3">Valor</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((os) => {
                    const msgWhats = `Olá ${os.client_name}! Aqui é da ${identityName}. Sua OS ${os.order_number} (${os.vehicle_plate}) está com status: ${rotuloStatus(os.status)}. Valor total: ${formatarMoeda(os.total_amount)}.`;
                    return (
                      <tr key={os.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-3 px-3 font-mono font-bold text-slate-900">
                          {os.order_number}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-800">{os.client_name}</td>
                        <td className="py-3 px-3 text-slate-600">
                          <div>{os.vehicle_desc || os.vehicle_info}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                              {os.vehicle_plate}
                            </span>
                            {os.vehicle_porte && (
                              <span className="text-[11px] text-slate-400">{os.vehicle_porte}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600">{formatarData(os.entry_date)}</td>
                        <td className="py-3 px-3 font-bold text-amber-600">
                          {formatarMoeda(os.total_amount)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-col gap-1">
                            <StatusBadge status={os.status} />
                            {podeGerenciar && <select
                              aria-label={`Trocar status da ${os.order_number}`}
                              value={os.status}
                              onChange={(e) => mudarStatus.mutate({ id: os.id, status: e.target.value as ServiceOrderStatus })}
                              className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white text-slate-600"
                            >
                              {TRANSICOES[os.status].map((status) => (
                                <option key={status} value={status}>{ROTULOS_STATUS[status]}</option>
                              ))}
                            </select>}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => imprimir(os)}
                              title="Imprimir Nota (A4)"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Printer size={16} />
                            </button>
                            <a
                              href={whatsappUrl(os.client_phone, msgWhats)}
                              target="_blank"
                              rel="noreferrer"
                              title="Enviar WhatsApp"
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                            >
                              <MessageCircle size={16} />
                            </a>
                            {podeGerenciar && <Link
                              to={`/ordens-servico/${os.id}`}
                              title="Editar"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-emerald-600"
                            >
                              <Edit size={16} />
                            </Link>}
                            {podeGerenciar && <button
                              type="button"
                              onClick={() => {
                                if (confirm(`Excluir a ordem ${os.order_number}?`)) {
                                  excluir.mutate(os.id);
                                }
                              }}
                              title="Excluir"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 size={16} />
                            </button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {paraImprimir && <DocumentPrintA4 doc={paraImprimir} />}
    </>
  );
};

export default ServiceOrders;
