import { useQuery } from '@tanstack/react-query';
import PrintHeaderA4 from './PrintHeaderA4';
import { formatarData, formatarMoeda } from '../lib/format';
import type { Item } from '../lib/documents';
import { rotuloStatus } from './StatusBadge';
import { useCompany } from '../context/CompanyContext';
import { getCompany } from '../lib/services/company';
import { companyIdentityName } from '../lib/companyIdentity';

export type DocumentoImprimivel = {
  tipo: 'OS' | 'ORÇAMENTO';
  numero: string;
  status: string;
  data?: string | null;
  hora_entrada?: string | null;
  previsao?: string | null;
  client_name: string;
  client_phone?: string | null;
  vehicle_plate: string;
  vehicle_desc?: string | null;
  vehicle_color?: string | null;
  vehicle_porte?: string | null;
  vehicle_km?: number | null;
  checklist_avarias?: string | null;
  payment_method?: string | null;
  description?: string | null;
  notes?: string | null;
  items: Item[];
  discount: number;
  total_amount: number;
  responsibles?: { name: string; role: string }[];
};

const DocumentPrintA4 = ({ doc }: { doc: DocumentoImprimivel }) => {
  const { user, selectedCompanyId } = useCompany();
  const companyId = user?.role === 'platform_admin' ? selectedCompanyId : user?.company_id ?? null;
  const { data: empresa } = useQuery({
    queryKey: ['company', companyId],
    queryFn: () => getCompany({ targetCompanyId: companyId }),
    enabled: Boolean(companyId),
  });
  const identityName = companyIdentityName(user, empresa?.name);

  return (
    <div className="print-only text-black text-xs leading-relaxed">
      <PrintHeaderA4
        tituloDocumento={doc.tipo === 'OS' ? 'Ordem de Serviço' : 'Orçamento'}
        numeroDocumento={doc.numero}
        subtitulo={`Emissão: ${formatarData(doc.data || new Date())}`}
        empresa={empresa ?? null}
      />

      <div className="grid grid-cols-2 gap-3 mb-4 border border-slate-300 rounded p-3">
        <div>
          <p className="font-bold text-slate-700 uppercase text-[10px] mb-1">Dados do Cliente</p>
          <p className="m-0 font-semibold text-sm">{doc.client_name}</p>
          {doc.client_phone && <p className="m-0">Telefone/WhatsApp: {doc.client_phone}</p>}
          <p className="m-0">Status: {rotuloStatus(doc.status)}</p>
          {doc.payment_method && <p className="m-0">Pagamento: {doc.payment_method}</p>}
        </div>
        <div>
          <p className="font-bold text-slate-700 uppercase text-[10px] mb-1">Dados do Veículo</p>
          <p className="m-0 font-semibold text-sm">
            {doc.vehicle_desc || 'Veículo'} — <span className="font-mono">{doc.vehicle_plate}</span>
          </p>
          <p className="m-0">
            {doc.vehicle_color ? `Cor: ${doc.vehicle_color}` : ''}
            {doc.vehicle_color && doc.vehicle_porte ? ' • ' : ''}
            {doc.vehicle_porte ? `Porte: ${doc.vehicle_porte}` : ''}
            {doc.vehicle_km ? ` • KM: ${doc.vehicle_km}` : ''}
          </p>
          {doc.hora_entrada && <p className="m-0">Entrada: {doc.hora_entrada}</p>}
          {doc.previsao && <p className="m-0">Previsão: {formatarData(doc.previsao)}</p>}
        </div>
      </div>

      {doc.checklist_avarias && (
        <div className="mb-4 border border-amber-300 bg-amber-50 rounded p-2.5">
          <p className="font-bold text-amber-900 uppercase text-[10px] mb-1">
            Checklist de Entrada / Avarias / Pertences
          </p>
          <p className="m-0 whitespace-pre-wrap">{doc.checklist_avarias}</p>
        </div>
      )}

      {doc.description && (
        <div className="mb-3">
          <p className="font-bold text-slate-700 uppercase text-[10px] mb-0.5">Descrição Geral</p>
          <p className="m-0 whitespace-pre-wrap">{doc.description}</p>
        </div>
      )}

      <table className="w-full border-collapse mb-4">
        <thead>
          <tr className="bg-neutral-900 text-white text-left">
            <th className="p-2 border border-neutral-800">Tipo</th>
            <th className="p-2 border border-neutral-800">Serviço / Produto</th>
            <th className="p-2 border border-neutral-800 text-right">Qtd</th>
            <th className="p-2 border border-neutral-800 text-right">Unitário</th>
            <th className="p-2 border border-neutral-800 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {doc.items.map((item, idx) => (
            <tr key={idx} className="border-b border-slate-200">
              <td className="p-2 border border-slate-200">
                {item.type === 'service' ? 'Serviço' : 'Produto'}
              </td>
              <td className="p-2 border border-slate-200">{item.description}</td>
              <td className="p-2 border border-slate-200 text-right">{item.quantity}</td>
              <td className="p-2 border border-slate-200 text-right">
                {formatarMoeda(item.unit_price)}
              </td>
              <td className="p-2 border border-slate-200 text-right font-semibold">
                {formatarMoeda(item.total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex justify-between items-start gap-4 mb-6">
        <div className="flex-1">
          {doc.responsibles && doc.responsibles.length > 0 && (
            <p className="m-0 mb-1">
              <strong>Equipe Responsável:</strong>{' '}
              {doc.responsibles.map((r) => `${r.name} (${r.role})`).join(', ')}
            </p>
          )}
          {doc.notes && (
            <p className="m-0 text-slate-700">
              <strong>Observações:</strong> {doc.notes}
            </p>
          )}
        </div>
        <div className="w-56 border border-slate-300 rounded p-2.5 bg-slate-50">
          {doc.discount > 0 && (
            <div className="flex justify-between mb-1">
              <span>Desconto:</span>
              <span>- {formatarMoeda(doc.discount)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm font-extrabold border-t border-slate-300 pt-1">
            <span>TOTAL:</span>
            <span>{formatarMoeda(doc.total_amount)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-8 mt-10 pt-4">
        <div className="text-center border-t border-slate-400 pt-1">
          {identityName}
        </div>
        <div className="text-center border-t border-slate-400 pt-1">
          Assinatura do Cliente ({doc.client_name})
        </div>
      </div>
    </div>
  );
};

export default DocumentPrintA4;
