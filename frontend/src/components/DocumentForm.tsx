import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatarMoeda } from '../lib/format';
import { lerItens, type Item } from '../lib/documents';
import { listClients } from '../lib/services/clients';
import { listVehicles } from '../lib/services/vehicles';
import { listCatalogItems } from '../lib/services/catalog';
import { listTeamMembers } from '../lib/services/team';
import { useCompany } from '../context/CompanyContext';
import ItemsEditor from './ItemsEditor';

export type DocumentoBase = {
  id?: string;
  client_id?: string;
  vehicle_id?: string;
  status?: string;
  description?: string | null;
  notes?: string | null;
  checklist_avarias?: string | null;
  payment_method?: string | null;
  entry_time?: string | null;
  items?: string | Item[] | null;
  discount?: number;
  entry_date?: string | null;
  estimated_date?: string | null;
  completion_date?: string | null;
  valid_until?: string | null;
  responsibles?: { id: string; name: string; role: string }[];
};

export type DocumentFormPayload = {
  client_id: string;
  vehicle_id: string;
  status: string;
  description: string;
  notes: string;
  checklist_avarias: string;
  payment_method: string;
  entry_time: string | null;
  responsible_ids?: string[];
  discount: number;
  items: Item[];
  [key: string]: string | number | Item[] | string[] | null | undefined;
};

type CampoData = { name: string; label: string };

type Props = {
  titulo: string;
  documento?: DocumentoBase | null;
  statusOpcoes: { value: string; label: string }[];
  camposData: CampoData[];
  mostrarResponsaveis?: boolean;
  somenteLeitura?: boolean;
  aviso?: string;
  onSalvar: (dados: DocumentFormPayload) => Promise<unknown>;
  voltarPara: string;
};

const paraInputDate = (valor: string | null | undefined) =>
  valor ? new Date(valor).toISOString().slice(0, 10) : '';

const DocumentForm = ({
  titulo,
  documento,
  statusOpcoes,
  camposData,
  mostrarResponsaveis = false,
  somenteLeitura = false,
  aviso,
  onSalvar,
  voltarPara,
}: Props) => {
  const navigate = useNavigate();
  const { user, selectedCompanyId } = useCompany();
  const targetCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const podeSelecionarResponsaveis =
    mostrarResponsaveis
    && (user?.role === 'company_admin'
      || (user?.role === 'platform_admin' && Boolean(targetCompanyId)));

  const [clientId, setClientId] = useState(documento?.client_id ?? '');
  const [vehicleId, setVehicleId] = useState(documento?.vehicle_id ?? '');
  const [status, setStatus] = useState(documento?.status ?? statusOpcoes[0]?.value ?? '');
  const [description, setDescription] = useState(documento?.description ?? '');
  const [notes, setNotes] = useState(documento?.notes ?? '');
  const [checklistAvarias, setChecklistAvarias] = useState(documento?.checklist_avarias ?? '');
  const [paymentMethod, setPaymentMethod] = useState(documento?.payment_method ?? 'Pendente');
  const [entryTime, setEntryTime] = useState(documento?.entry_time ?? '');
  const [responsibleIds, setResponsibleIds] = useState<string[]>(
    () => documento?.responsibles?.map((r) => r.id) ?? [],
  );
  const [discount, setDiscount] = useState(documento?.discount ?? 0);
  const [items, setItems] = useState<Item[]>(() => lerItens(documento?.items));
  const [datas, setDatas] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      camposData.map((c) => [c.name, paraInputDate(documento?.[c.name as keyof DocumentoBase] as string)]),
    ),
  );
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const { data: clientes = [] } = useQuery({
    queryKey: ['clients', targetCompanyId],
    queryFn: async () => (await listClients({ targetCompanyId }))
      .map(({ id, name, phone }) => ({ id, name, phone })),
  });

  const { data: veiculos = [] } = useQuery({
    queryKey: ['vehicles', targetCompanyId],
    queryFn: async () => (await listVehicles({ targetCompanyId }))
      .map(({ id, client_id, plate, brand, model, color, porte }) => ({
        id,
        client_id,
        plate,
        brand,
        model,
        color,
        porte,
      })),
  });

  const { data: catalogo = [] } = useQuery({
    queryKey: ['catalog', targetCompanyId, 'active'],
    queryFn: () => listCatalogItems(true, { targetCompanyId }),
  });

  const { data: equipe = [] } = useQuery({
    queryKey: ['team', targetCompanyId, 'active'],
    queryFn: () => listTeamMembers({ targetCompanyId }, true),
    enabled: podeSelecionarResponsaveis,
  });

  const alternarResponsavel = (id: string) => {
    setResponsibleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  // O veículo é sempre escolhido dentro do cliente selecionado — evita a
  // combinação inválida que o servidor recusaria.
  const veiculosDoCliente = useMemo(
    () => veiculos.filter((v) => v.client_id === clientId),
    [veiculos, clientId],
  );

  // Trocar de cliente invalida o veículo escolhido antes.
  useEffect(() => {
    if (vehicleId && !veiculosDoCliente.some((v) => v.id === vehicleId)) {
      setVehicleId('');
    }
  }, [clientId, veiculosDoCliente, vehicleId]);

  const totais = useMemo(() => {
    const mao = items.filter((i) => i.type === 'service').reduce((s, i) => s + i.total, 0);
    const pecas = items.filter((i) => i.type === 'part').reduce((s, i) => s + i.total, 0);
    return { mao, pecas, total: mao + pecas - (Number(discount) || 0) };
  }, [items, discount]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    if (!clientId) return setErro('Escolha o cliente.');
    if (!vehicleId) return setErro('Escolha o veículo.');
    if (items.length === 0) return setErro('Adicione ao menos um serviço ou peça.');
    if (items.some((i) => !i.description.trim())) return setErro('Descreva todos os itens.');
    if (totais.total < 0) return setErro('O desconto não pode ser maior que o total.');

    setSalvando(true);
    try {
      await onSalvar({
        client_id: clientId,
        vehicle_id: vehicleId,
        status,
        description,
        notes,
        checklist_avarias: checklistAvarias,
        payment_method: paymentMethod,
        entry_time: entryTime || null,
        ...(podeSelecionarResponsaveis ? { responsible_ids: responsibleIds } : {}),
        discount: Number(discount) || 0,
        items,
        ...Object.fromEntries(camposData.map((c) => [c.name, datas[c.name] || null])),
      });
      navigate(voltarPara);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={enviar}>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>{titulo}</h2>

        {aviso && <div className="alert-success">{aviso}</div>}
        {erro && <div className="alert-error">{erro}</div>}

        <div className="form-grid">
          <div className="field">
            <label htmlFor="client_id">Cliente *</label>
            <select
              id="client_id"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              disabled={somenteLeitura}
              required
            >
              <option value="">Selecione…</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="vehicle_id">Veículo *</label>
            <select
              id="vehicle_id"
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              disabled={somenteLeitura || !clientId}
              required
            >
              <option value="">
                {!clientId
                  ? 'Escolha o cliente primeiro'
                  : veiculosDoCliente.length === 0
                    ? 'Este cliente não tem veículo cadastrado'
                    : 'Selecione…'}
              </option>
              {veiculosDoCliente.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate}{[v.brand, v.model].filter(Boolean).length ? ` — ${[v.brand, v.model].filter(Boolean).join(' ')}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="status">Situação</label>
            <select
              id="status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              disabled={somenteLeitura}
            >
              {statusOpcoes.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          {camposData.map((campo) => (
            <div className="field" key={campo.name}>
              <label htmlFor={campo.name}>{campo.label}</label>
              <input
                id={campo.name}
                type="date"
                value={datas[campo.name] ?? ''}
                onChange={(e) => setDatas((d) => ({ ...d, [campo.name]: e.target.value }))}
                disabled={somenteLeitura}
              />
            </div>
          ))}

          <div className="field">
            <label htmlFor="payment_method">Forma de Pagamento</label>
            <select
              id="payment_method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              disabled={somenteLeitura}
            >
              <option value="Pendente">Pendente</option>
              <option value="PIX">PIX</option>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Cartão Crédito">Cartão Crédito</option>
              <option value="Cartão Débito">Cartão Débito</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="entry_time">Hora de Entrada</label>
            <input
              id="entry_time"
              type="time"
              value={entryTime}
              onChange={(e) => setEntryTime(e.target.value)}
              disabled={somenteLeitura}
            />
          </div>

          <div className="field full">
            <label htmlFor="checklist_avarias">Checklist de Entrada / Avarias / Pertences</label>
            <textarea
              id="checklist_avarias"
              rows={2}
              value={checklistAvarias}
              onChange={(e) => setChecklistAvarias(e.target.value)}
              disabled={somenteLeitura}
              placeholder="Ex: Risco no para-choque traseiro, tapetes completos, sem estepe..."
            />
          </div>

          <div className="field full">
            <label htmlFor="description">Observações / Descrição do Serviço</label>
            <textarea
              id="description"
              rows={2}
              value={description ?? ''}
              onChange={(e) => setDescription(e.target.value)}
              disabled={somenteLeitura}
              placeholder="O que o cliente solicitou"
            />
          </div>

          {podeSelecionarResponsaveis && (
            <div className="field full">
              <label>Equipe Responsável (Lavadores / Detalhadores)</label>
              {equipe.length === 0 ? (
                <p className="text-xs text-slate-500 m-0">
                  Nenhum responsável ativo cadastrado. Cadastre em Equipe / Lavadores.
                </p>
              ) : (
                <div className="flex flex-wrap gap-3 mt-1">
                  {equipe.map((membro) => (
                    <label
                      key={membro.id}
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${
                        responsibleIds.includes(membro.id)
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={responsibleIds.includes(membro.id)}
                        onChange={() => alternarResponsavel(membro.id)}
                        disabled={somenteLeitura}
                      />
                      <span>{membro.name}</span>
                      <span className="text-xs text-slate-400">({membro.role})</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <ItemsEditor
            items={items}
            onChange={setItems}
            disabled={somenteLeitura}
            catalogItems={catalogo}
          />

          <div className="field">
            <label htmlFor="discount">Desconto (R$)</label>
            <input
              id="discount"
              type="number"
              min="0"
              step="0.01"
              value={discount}
              onChange={(e) => setDiscount(Number(e.target.value) || 0)}
              disabled={somenteLeitura}
            />
          </div>

          <div className="field full">
            <div className="totals">
              <div className="totals-row">
                <span>Mão de obra</span><span>{formatarMoeda(totais.mao)}</span>
              </div>
              <div className="totals-row">
                <span>Peças</span><span>{formatarMoeda(totais.pecas)}</span>
              </div>
              <div className="totals-row">
                <span>Desconto</span><span>− {formatarMoeda(Number(discount) || 0)}</span>
              </div>
              <div className="totals-row grand">
                <span>Total</span><span>{formatarMoeda(totais.total)}</span>
              </div>
            </div>
          </div>

          <div className="field full">
            <label htmlFor="notes">Observações internas</label>
            <textarea
              id="notes"
              rows={2}
              value={notes ?? ''}
              onChange={(e) => setNotes(e.target.value)}
              disabled={somenteLeitura}
              placeholder="Não aparece para o cliente"
            />
          </div>
        </div>

        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={() => navigate(voltarPara)}>
            {somenteLeitura ? 'Voltar' : 'Cancelar'}
          </button>
          {!somenteLeitura && (
            <button type="submit" className="btn-primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          )}
        </div>
      </div>
    </form>
  );
};

export default DocumentForm;
