import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Edit, Package, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { formatarMoeda } from '../lib/format';
import {
  deleteCatalogItem,
  listCatalogItems,
  saveCatalogItem,
  type CatalogItem,
  type CatalogItemInput,
} from '../lib/services/catalog';
import { useCompany } from '../context/CompanyContext';
import EmptyState from '../components/EmptyState';
import { SkeletonRows } from '../components/Skeleton';

type FormCatalogo = {
  name: string;
  type: 'servico' | 'produto';
  category: string;
  description: string;
  unit_price: string;
  stock_quantity: string;
  active: boolean;
};

const VAZIO: FormCatalogo = {
  name: '',
  type: 'servico',
  category: 'Lavagem',
  description: '',
  unit_price: '0',
  stock_quantity: '0',
  active: true,
};

const ServicesInventory = () => {
  const queryClient = useQueryClient();
  const { user, selectedCompanyId } = useCompany();
  const podeGerenciar = user?.role !== 'staff';
  const targetCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const [aba, setAba] = useState<'todos' | 'servico' | 'produto'>('todos');
  const [modalAberto, setModalAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState<FormCatalogo>(VAZIO);
  const [erro, setErro] = useState('');

  const { data: itens = [], isLoading } = useQuery({
    queryKey: ['catalog', targetCompanyId],
    queryFn: () => listCatalogItems(false, { targetCompanyId }),
  });

  const salvar = useMutation({
    mutationFn: (payload: CatalogItemInput) =>
      saveCatalogItem(editandoId, payload, targetCompanyId),
    onSuccess: () => {
      setErro('');
      setModalAberto(false);
      setEditandoId(null);
      setForm(VAZIO);
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível salvar.'),
  });

  const excluir = useMutation({
    mutationFn: deleteCatalogItem,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['catalog'] }),
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível excluir.'),
  });

  const resumo = useMemo(() => {
    const servicosAtivos = itens.filter((i) => i.type === 'servico' && i.active).length;
    const produtos = itens.filter((i) => i.type === 'produto');
    const valorEstoque = produtos.reduce((acc, p) => acc + p.unit_price * p.stock_quantity, 0);
    const estoqueBaixo = produtos.filter((p) => p.stock_quantity <= 5).length;
    return { servicosAtivos, valorEstoque, estoqueBaixo };
  }, [itens]);

  const filtrados = useMemo(
    () => (aba === 'todos' ? itens : itens.filter((i) => i.type === aba)),
    [itens, aba],
  );

  const abrirNovo = (tipo: 'servico' | 'produto' = 'servico') => {
    setEditandoId(null);
    setForm({ ...VAZIO, type: tipo, category: tipo === 'servico' ? 'Lavagem' : 'Insumos' });
    setErro('');
    setModalAberto(true);
  };

  const abrirEditar = (item: CatalogItem) => {
    setEditandoId(item.id);
    setForm({
      name: item.name,
      type: item.type,
      category: item.category,
      description: item.description ?? '',
      unit_price: String(item.unit_price),
      stock_quantity: String(item.stock_quantity),
      active: item.active,
    });
    setErro('');
    setModalAberto(true);
  };

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    salvar.mutate({
      name: form.name,
      type: form.type,
      category: form.category,
      description: form.description || null,
      unit_price: Number(form.unit_price) || 0,
      stock_quantity: Number(form.stock_quantity) || 0,
      active: form.active,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 m-0">
            Catálogo de Serviços & Estoque
          </h1>
          <p className="text-sm text-slate-500 mt-1 mb-0">
            Serviços oficiais da Bruno Lava Car e controle de produtos e insumos.
          </p>
        </div>
        {podeGerenciar && <div className="flex gap-2">
          <button
            type="button"
            onClick={() => abrirNovo('produto')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white font-semibold text-sm"
          >
            <Plus size={16} /> Novo Produto
          </button>
          <button
            type="button"
            onClick={() => abrirNovo('servico')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm"
          >
            <Plus size={16} /> Novo Serviço
          </button>
        </div>}
      </div>

      {erro && <div className="alert-error">{erro}</div>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border-0 shadow-lg rounded-lg p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-slate-500 m-0">Serviços Ativos</p>
            <p className="text-3xl font-extrabold text-slate-900 mt-1 mb-0">
              {resumo.servicosAtivos}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-100 text-emerald-700">
            <Sparkles size={24} />
          </div>
        </div>

        <div className="bg-white border-0 shadow-lg rounded-lg p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-slate-500 m-0">
              Valor em Estoque (Produtos)
            </p>
            <p className="text-3xl font-extrabold text-amber-600 mt-1 mb-0">
              {formatarMoeda(resumo.valorEstoque)}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-amber-100 text-amber-700">
            <Package size={24} />
          </div>
        </div>

        <div className="bg-white border-0 shadow-lg rounded-lg p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-slate-500 m-0">
              Alertas Estoque Baixo (&le; 5)
            </p>
            <p className="text-3xl font-extrabold text-red-600 mt-1 mb-0">
              {resumo.estoqueBaixo}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-red-100 text-red-600">
            <AlertTriangle size={24} />
          </div>
        </div>
      </div>

      <div className="bg-white border-0 shadow-lg rounded-lg p-5">
        <div className="flex gap-2 mb-4">
          {[
            { key: 'todos', label: 'Todos' },
            { key: 'servico', label: 'Serviços de Estética' },
            { key: 'produto', label: 'Produtos / Insumos' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setAba(tab.key as typeof aba)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                aba === tab.key
                  ? 'bg-neutral-950 text-emerald-400 border-neutral-950'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <SkeletonRows count={5} />
        ) : filtrados.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={28} />}
            title="Nenhum item encontrado"
            description="Adicione serviços de estética ou produtos/insumos ao catálogo."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Nome / Descrição</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Categoria</th>
                  <th className="py-2.5 px-3">Valor Unit.</th>
                  <th className="py-2.5 px-3">Estoque</th>
                  <th className="py-2.5 px-3">Status</th>
                  {podeGerenciar && <th className="py-2.5 px-3 text-right">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {filtrados.map((item) => (
                  <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50">
                    {podeGerenciar && <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      {item.description && (
                        <div className="text-xs text-slate-500 max-w-md">{item.description}</div>
                      )}
                    </td>}
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          item.type === 'servico'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {item.type === 'servico' ? 'Serviço' : 'Produto'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{item.category}</td>
                    <td className="py-3 px-3 font-bold text-amber-600">
                      {formatarMoeda(item.unit_price)}
                    </td>
                    <td className="py-3 px-3">
                      {item.type === 'produto' ? (
                        <span
                          className={`font-semibold ${
                            item.stock_quantity <= 5 ? 'text-red-600' : 'text-slate-700'
                          }`}
                        >
                          {item.stock_quantity} un.
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          item.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {item.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => abrirEditar(item)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                          title="Editar"
                        >
                          <Edit size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Remover "${item.name}" do catálogo?`)) {
                              excluir.mutate(item.id);
                            }
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                          title="Excluir"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {podeGerenciar && modalAberto && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 m-0">
                {editandoId ? 'Editar Item do Catálogo' : 'Novo Item no Catálogo'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={enviar} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo *</label>
                  <select
                    value={form.type}
                    onChange={(e) =>
                      setForm({ ...form, type: e.target.value as 'servico' | 'produto' })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  >
                    <option value="servico">Serviço de Estética</option>
                    <option value="produto">Produto / Insumo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Categoria *
                  </label>
                  <input
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="Lavagem, Polimento, Insumos…"
                    required
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nome *</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Descrição
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Valor Unitário (R$) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.unit_price}
                    onChange={(e) => setForm({ ...form, unit_price: e.target.value })}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                {form.type === 'produto' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Qtd. em Estoque
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.stock_quantity}
                      onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />
                Item ativo para seleção nas OS e Orçamentos
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvar.isPending}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-neutral-950 font-bold text-sm"
                >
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

export default ServicesInventory;
