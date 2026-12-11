import { useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Pencil,
  Trash2,
  Users,
  Phone,
  MessageCircle,
  Upload,
  Car,
  Search,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { whatsappUrl } from '../lib/format';
import { deleteClient, importClients, listClients, saveClient, type Client, type ClientInput } from '../lib/services/clients';
import { useCompany } from '../context/CompanyContext';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { SkeletonCards } from '../components/Skeleton';

type Cliente = Client;

const PORTES = ['Hatch / Pequeno', 'Sedan / Médio', 'SUV / Caminhonete', 'Utilitário / Van'];

const Clients = () => {
  const queryClient = useQueryClient();
  const { user, selectedCompanyId } = useCompany();
  const podeGerenciar = user?.role !== 'staff';
  const targetCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [erro, setErro] = useState('');
  const [avisoImport, setAvisoImport] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: clientes = [], isLoading } = useQuery({
    queryKey: ['clients', targetCompanyId],
    queryFn: () => listClients({ targetCompanyId }),
  });

  const salvar = useMutation({
    mutationFn: (dados: ClientInput) =>
      saveClient(editando?.id ?? null, dados, targetCompanyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      fechar();
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível salvar.'),
  });

  const excluir = useMutation({
    mutationFn: deleteClient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível excluir.'),
  });

  const importar = useMutation({
    mutationFn: (rows: ClientInput[]) => importClients(rows, targetCompanyId),
    onSuccess: (res) => {
      setAvisoImport(
        `Importação concluída: ${res.imported} cliente(s) importado(s), ${res.skipped} ignorado(s).`,
      );
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Erro ao importar planilha.'),
  });

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return clientes;
    return clientes.filter((c) => {
      const camposCliente = [c.name, c.cpf_cnpj, c.phone, c.email].filter(Boolean);
      const placasVeiculos = (c.vehicles ?? []).flatMap((v) => [
        v.plate,
        v.model ?? '',
        v.brand ?? '',
      ]);
      return [...camposCliente, ...placasVeiculos].some((v) =>
        v!.toLowerCase().includes(termo),
      );
    });
  }, [clientes, busca]);

  const abrir = (cliente: Cliente | null) => {
    setEditando(cliente);
    setErro('');
    setAberto(true);
  };

  const fechar = () => {
    setAberto(false);
    setEditando(null);
    setErro('');
  };

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const bruto = Object.fromEntries(form);
    const payload: ClientInput = {
      name: String(bruto.name ?? ''),
      phone: String(bruto.phone ?? '').trim() || null,
      notes: String(bruto.notes ?? '').trim() || null,
    };
    if (!editando && String(bruto.vehicle_plate ?? '').trim()) {
      payload.vehicle = {
        model: String(bruto.vehicle_model ?? '').trim() || null,
        plate: String(bruto.vehicle_plate),
        color: String(bruto.vehicle_color ?? '').trim() || null,
        porte: String(bruto.vehicle_porte ?? '').trim() || null,
      };
    }
    salvar.mutate(payload);
  };

  const confirmarExclusao = (cliente: Cliente) => {
    setErro('');
    if (
      window.confirm(
        `Excluir ${cliente.name}? Clientes com veículos ou ordens de serviço não podem ser excluídos.`,
      )
    ) {
      excluir.mutate(cliente.id);
    }
  };

  const lidarComPlanilha = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    setErro('');
    setAvisoImport('');
    try {
      const buffer = await arquivo.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const primeiraAba = wb.SheetNames[0];
      const folha = primeiraAba ? wb.Sheets[primeiraAba] : undefined;
      if (!folha) return;
      const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(folha);
      const normalizadas: ClientInput[] = linhas.map((row) => {
        const plate = String(row['Placa'] ?? row['placa'] ?? row['plate'] ?? '').trim();
        return {
          name: String(row['Nome*'] ?? row['Nome'] ?? row['nome'] ?? row['name'] ?? ''),
          phone: String(row['Telefone'] ?? row['telefone'] ?? row['phone'] ?? ''),
          notes: String(row['Observações'] ?? row['Observacoes'] ?? row['notes'] ?? ''),
          ...(plate
            ? {
                vehicle: {
                  plate,
                  model: String(
                    row['Veículo'] ?? row['Veiculo'] ?? row['veiculo'] ?? row['vehicle'] ?? '',
                  ),
                  color: String(row['Cor'] ?? row['cor'] ?? row['color'] ?? ''),
                  porte: String(row['Porte'] ?? row['porte'] ?? ''),
                },
              }
            : {}),
        };
      });
      importar.mutate(normalizadas);
    } catch {
      setErro('Não foi possível ler o arquivo. Use .xlsx, .xls ou .csv.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clientes & Veículos"
        subtitle="Cadastro de clientes, frota atendida e importação rápida via planilha."
        actions={podeGerenciar ? (
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={lidarComPlanilha}
            />
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white font-semibold text-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={importar.isPending}
            >
              <Upload size={16} />
              {importar.isPending ? 'Importando…' : 'Importar Excel / CSV'}
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm"
              onClick={() => abrir(null)}
            >
              <Plus size={16} /> Novo Cliente
            </button>
          </div>
        ) : undefined}
      />

      {avisoImport && <div className="alert-success">{avisoImport}</div>}
      {erro && !aberto && <div className="alert-error">{erro}</div>}

      <div className="relative max-w-md">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, placa ou telefone…"
          className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-200 text-sm shadow-sm focus:outline-none focus:border-emerald-500"
        />
      </div>

      {isLoading ? (
        <SkeletonCards count={6} />
      ) : filtrados.length === 0 ? (
        <EmptyState
          icon={<Users size={28} />}
          title={busca ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado ainda'}
          description={
            busca
              ? 'Tente outro nome, placa ou telefone.'
              : 'Cadastre o primeiro cliente ou importe sua planilha Excel/CSV.'
          }
          action={
            !busca && podeGerenciar && (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-neutral-950 font-bold text-sm"
                onClick={() => abrir(null)}
              >
                <Plus size={16} /> Novo Cliente
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtrados.map((cliente) => (
            <div
              key={cliente.id}
              className="bg-white border-0 shadow-lg rounded-lg p-5 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h3 className="text-base font-bold text-slate-900 m-0">{cliente.name}</h3>
                  <div className="flex items-center gap-1">
                    {cliente.phone && (
                      <a
                        href={whatsappUrl(
                          cliente.phone,
                          `Olá ${cliente.name}! Tudo bem? Aqui é da Bruno Lava Car — Estética Automotiva.`,
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                        title="Conversar no WhatsApp"
                      >
                        <MessageCircle size={16} />
                      </a>
                    )}
                    {podeGerenciar && <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                      onClick={() => abrir(cliente)}
                      aria-label={`Editar ${cliente.name}`}
                    >
                      <Pencil size={16} />
                    </button>}
                    {podeGerenciar && <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                      onClick={() => confirmarExclusao(cliente)}
                      aria-label={`Excluir ${cliente.name}`}
                    >
                      <Trash2 size={16} />
                    </button>}
                  </div>
                </div>

                {cliente.phone && (
                  <p className="text-xs text-slate-600 flex items-center gap-1.5 m-0 mb-2">
                    <Phone size={13} className="text-slate-400" />
                    {cliente.phone}
                  </p>
                )}

                {cliente.vehicles && cliente.vehicles.length > 0 && (
                  <div className="space-y-1.5 mt-2">
                    {cliente.vehicles.map((v) => (
                      <div
                        key={v.id}
                        className="flex flex-wrap items-center gap-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5"
                      >
                        <Car size={13} className="text-emerald-600 shrink-0" />
                        <span className="font-semibold text-slate-800">
                          {[v.brand, v.model].filter(Boolean).join(' ') || 'Veículo'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-neutral-950 text-amber-400 font-mono text-[11px] font-bold">
                          {v.plate}
                        </span>
                        {v.color && <span className="text-slate-500">{v.color}</span>}
                        {v.porte && <span className="text-slate-400">• {v.porte}</span>}
                      </div>
                    ))}
                  </div>
                )}

                {cliente.notes && (
                  <p className="text-xs text-slate-500 mt-2.5 mb-0 line-clamp-2">{cliente.notes}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {aberto && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-content">
            <h2 style={{ marginTop: 0 }}>
              {editando ? 'Editar cliente' : 'Novo cliente e veículo'}
            </h2>
            {erro && <div className="alert-error">{erro}</div>}

            <form onSubmit={enviar}>
              <div className="form-grid">
                <div className="field full">
                  <label htmlFor="c-name">Nome *</label>
                  <input id="c-name" name="name" defaultValue={editando?.name} required />
                </div>

                <div className="field full">
                  <label htmlFor="c-phone">Telefone / WhatsApp</label>
                  <input
                    id="c-phone"
                    name="phone"
                    defaultValue={editando?.phone ?? ''}
                    placeholder="(48) 99999-9999"
                  />
                </div>

                {!editando && (
                  <>
                    <div className="field">
                      <label htmlFor="v-model">Veículo (Modelo/Marca)</label>
                      <input
                        id="v-model"
                        name="vehicle_model"
                        placeholder="Ex: Honda Civic"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="v-plate">Placa</label>
                      <input
                        id="v-plate"
                        name="vehicle_plate"
                        placeholder="ABC1D23"
                        className="uppercase"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="v-color">Cor</label>
                      <input id="v-color" name="vehicle_color" placeholder="Ex: Preto" />
                    </div>
                    <div className="field">
                      <label htmlFor="v-porte">Porte</label>
                      <select id="v-porte" name="vehicle_porte" defaultValue="">
                        <option value="">Selecione…</option>
                        {PORTES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div className="field full">
                  <label htmlFor="c-notes">Observações</label>
                  <textarea
                    id="c-notes"
                    name="notes"
                    rows={2}
                    defaultValue={editando?.notes ?? ''}
                  />
                </div>
              </div>

              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={fechar}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary" disabled={salvar.isPending}>
                  {salvar.isPending ? 'Salvando…' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Clients;
