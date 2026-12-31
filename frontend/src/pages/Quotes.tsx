import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightCircle,
  Edit,
  FileSignature,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { formatarData, formatarMoeda, whatsappUrl } from '../lib/format';
import { useCompany } from '../context/CompanyContext';
import { getCompany } from '../lib/services/company';
import { companyIdentityName } from '../lib/companyIdentity';
import { convertQuote, deleteQuote, listQuotes } from '../lib/services/quotes';
import type { Quote as Orcamento } from '../lib/services/quotes';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { SkeletonRows } from '../components/Skeleton';
import DocumentPrintA4, { type DocumentoImprimivel } from '../components/DocumentPrintA4';

const Quotes = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user, selectedCompanyId } = useCompany();
  const identityCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const { data: selectedCompany } = useQuery({
    queryKey: ['company', identityCompanyId],
    queryFn: () => getCompany({ targetCompanyId: identityCompanyId }),
    enabled: Boolean(identityCompanyId),
  });
  const identityName = companyIdentityName(user, selectedCompany?.name);
  const targetCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState('');
  const [paraImprimir, setParaImprimir] = useState<DocumentoImprimivel | null>(null);

  const { data: orcamentos = [], isLoading } = useQuery({
    queryKey: ['quotes', targetCompanyId],
    queryFn: () => listQuotes({ targetCompanyId }),
  });

  const excluir = useMutation({
    mutationFn: deleteQuote,
    onSuccess: () => {
      setErro('');
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível excluir.'),
  });

  const converter = useMutation({
    mutationFn: convertQuote,
    onSuccess: (ordem) => {
      setErro('');
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['service-orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/ordens-servico/${ordem.id}`);
    },
    onError: (e) =>
      setErro(e instanceof Error ? e.message : 'Não foi possível converter o orçamento.'),
  });

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return orcamentos;
    return orcamentos.filter(
      (orc) =>
        orc.quote_number.toLowerCase().includes(q) ||
        orc.client_name.toLowerCase().includes(q) ||
        orc.vehicle_plate.toLowerCase().includes(q) ||
        orc.vehicle_info.toLowerCase().includes(q),
    );
  }, [orcamentos, busca]);

  const imprimir = (orc: Orcamento) => {
    setParaImprimir({
      tipo: 'ORÇAMENTO',
      numero: orc.quote_number,
      status: orc.status,
      data: new Date().toISOString(),
      previsao: orc.valid_until,
      client_name: orc.client_name,
      client_phone: orc.client_phone,
      vehicle_plate: orc.vehicle_plate,
      vehicle_desc: orc.vehicle_desc || orc.vehicle_info,
      vehicle_color: orc.vehicle_color,
      vehicle_porte: orc.vehicle_porte,
      vehicle_km: orc.vehicle_km,
      checklist_avarias: orc.checklist_avarias,
      payment_method: orc.payment_method,
      description: orc.description,
      notes: orc.notes,
      items: orc.items,
      discount: orc.discount ?? 0,
      total_amount: orc.total_amount,
    });
    setTimeout(() => window.print(), 80);
  };

  return (
    <>
      <div className="no-print space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 m-0">Orçamentos</h1>
            <p className="text-sm text-slate-500 mt-1 mb-0">
              Propostas de estética automotiva prontas para aprovação e conversão em OS.
            </p>
          </div>
          <Link
            to="/orcamentos/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm shadow-sm transition-colors"
          >
            <Plus size={18} /> Novo Orçamento
          </Link>
        </div>

        {erro && <div className="alert-error">{erro}</div>}

        <div className="bg-white border-0 shadow-lg rounded-lg p-5">
          <div className="relative max-w-md mb-4">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por número, cliente ou placa…"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          {isLoading ? (
            <SkeletonRows count={4} />
          ) : filtrados.length === 0 ? (
            <EmptyState
              icon={<FileSignature size={28} />}
              title="Nenhum orçamento ainda"
              description="Crie um orçamento para enviar ao cliente antes de iniciar o serviço."
              action={
                <Link
                  to="/orcamentos/new"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-neutral-950 font-bold text-sm"
                >
                  <Plus size={16} /> Novo Orçamento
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
                    <th className="py-2.5 px-3">Veículo / Placa</th>
                    <th className="py-2.5 px-3">Validade</th>
                    <th className="py-2.5 px-3">Valor</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((orc) => {
                    const msgWhats = `Olá ${orc.client_name}! Segue o orçamento ${orc.quote_number} da ${identityName} para o veículo ${orc.vehicle_plate} no valor total de ${formatarMoeda(orc.total_amount)}.`;
                    const podeConverter = orc.status === 'approved';
                    return (
                      <tr key={orc.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-3 px-3 font-mono font-bold text-slate-900">
                          {orc.quote_number}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-800">{orc.client_name}</td>
                        <td className="py-3 px-3 text-slate-600">
                          <span>{orc.vehicle_desc || orc.vehicle_info}</span>
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                            {orc.vehicle_plate}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-600">{formatarData(orc.valid_until)}</td>
                        <td className="py-3 px-3 font-bold text-amber-600">
                          {formatarMoeda(orc.total_amount)}
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge status={orc.status} />
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {podeConverter && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`Converter o orçamento ${orc.quote_number} em OS?`)) {
                                    converter.mutate(orc.id);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-xs"
                                title="Aprovar e Converter em OS"
                              >
                                <ArrowRightCircle size={14} /> Converter em OS
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => imprimir(orc)}
                              title="Imprimir Orçamento (A4)"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Printer size={16} />
                            </button>
                            <a
                              href={whatsappUrl(orc.client_phone, msgWhats)}
                              target="_blank"
                              rel="noreferrer"
                              title="Enviar WhatsApp"
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                            >
                              <MessageCircle size={16} />
                            </a>
                            <Link
                              to={`/orcamentos/${orc.id}`}
                              title="Editar"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-emerald-600"
                            >
                              <Edit size={16} />
                            </Link>
                            {orc.status !== 'converted' && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`Excluir o orçamento ${orc.quote_number}?`)) {
                                    excluir.mutate(orc.id);
                                  }
                                }}
                                title="Excluir"
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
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

export default Quotes;
