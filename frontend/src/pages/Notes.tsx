import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, StickyNote, Paperclip, X } from 'lucide-react';
import { formatarData } from '../lib/format';
import {
  deleteNote,
  listNotes,
  saveNote,
  type Note,
  type NoteDraft,
  type NoteFile,
} from '../lib/services/notes';
import {
  createSignedFileUrl,
  removeStoredFile,
  uploadFiles,
  type StoredFile,
} from '../lib/services/storage';
import { listClients } from '../lib/services/clients';
import { listVehicles } from '../lib/services/vehicles';
import { listServiceOrders } from '../lib/services/serviceOrders';
import { useCompany } from '../context/CompanyContext';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { SkeletonCards } from '../components/Skeleton';

type Nota = Note;

const TIPOS: { value: Note['type']; label: string }[] = [
  { value: 'general', label: 'Geral' },
  { value: 'service_order', label: 'Ordem de serviço' },
  { value: 'client', label: 'Cliente' },
  { value: 'vehicle', label: 'Veículo' },
];

const rotuloTipo = (tipo: string) => TIPOS.find((t) => t.value === tipo)?.label ?? tipo;

const Notes = () => {
  const queryClient = useQueryClient();
  const { selectedCompanyId } = useCompany();
  const scope = selectedCompanyId ? { targetCompanyId: selectedCompanyId } : undefined;
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Nota | null>(null);
  const [anexos, setAnexos] = useState<NoteFile[]>([]);
  const [arquivosPendentes, setArquivosPendentes] = useState<File[]>([]);
  const [enviandoArquivo, setEnviandoArquivo] = useState(false);
  const [erro, setErro] = useState('');
  const [tipoSelecionado, setTipoSelecionado] = useState<Note['type']>('general');
  const [vinculo, setVinculo] = useState('');

  // As listas para o seletor de vínculo só são buscadas quando o tipo escolhido
  // realmente precisa delas.
  const precisaDe = (t: string) => aberto && tipoSelecionado === t;

  const { data: clientes = [], isLoading: carregandoClientes } = useQuery({
    queryKey: ['clients', selectedCompanyId],
    queryFn: () => listClients(scope),
    enabled: precisaDe('client'),
  });

  const { data: veiculos = [], isLoading: carregandoVeiculos } = useQuery({
    queryKey: ['vehicles', selectedCompanyId],
    queryFn: () => listVehicles(scope),
    enabled: precisaDe('vehicle'),
  });

  const { data: ordens = [], isLoading: carregandoOrdens } = useQuery({
    queryKey: ['service-orders', selectedCompanyId],
    queryFn: () => listServiceOrders(scope),
    enabled: precisaDe('service_order'),
  });

  const carregandoVinculos = carregandoClientes || carregandoVeiculos || carregandoOrdens;

  const opcoesVinculo = useMemo(() => {
    if (tipoSelecionado === 'client') {
      return clientes.map((c) => ({ id: c.id, rotulo: c.name }));
    }
    if (tipoSelecionado === 'vehicle') {
      return veiculos.map((v) => ({
        id: v.id,
        rotulo: [v.plate, [v.brand, v.model].filter(Boolean).join(' ')].filter(Boolean).join(' — '),
      }));
    }
    if (tipoSelecionado === 'service_order') {
      return ordens.map((os) => ({
        id: os.id,
        rotulo: `${os.order_number}${os.client_name ? ` — ${os.client_name}` : ''}`,
      }));
    }
    return [];
  }, [tipoSelecionado, clientes, veiculos, ordens]);

  const { data: notas = [], isLoading } = useQuery({
    queryKey: ['notes', selectedCompanyId],
    queryFn: () => listNotes(scope),
  });

  const salvar = useMutation({
    mutationFn: ({ id, dados }: { id: string | null; dados: NoteDraft }) =>
      saveNote(id, dados, scope),
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível salvar.'),
  });

  const excluir = useMutation({
    mutationFn: (id: string) => deleteNote(id, scope),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notes', selectedCompanyId] }),
    onError: (e) => setErro(e instanceof Error ? e.message : 'Não foi possível excluir.'),
  });

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return notas.filter((nota) => {
      if (tipo && nota.type !== tipo) return false;
      if (!termo) return true;
      return [nota.title, nota.content].filter(Boolean).some((c) => c!.toLowerCase().includes(termo));
    });
  }, [notas, busca, tipo]);

  const abrir = (nota: Nota | null) => {
    setEditando(nota);
    setAnexos(nota?.files ?? []);
    setArquivosPendentes([]);
    setTipoSelecionado(nota?.type ?? 'general');
    setVinculo(nota?.related_id ?? '');
    setErro('');
    setAberto(true);
  };

  const fechar = () => {
    setAberto(false);
    setEditando(null);
    setAnexos([]);
    setArquivosPendentes([]);
    setTipoSelecionado('general');
    setVinculo('');
    setErro('');
  };

  const enviarArquivos = async (arquivos: FileList | null) => {
    if (!arquivos || arquivos.length === 0) return;
    setErro('');
    setArquivosPendentes((atuais) => [...atuais, ...Array.from(arquivos)]);
  };

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const dados: NoteDraft = {
      title: String(form.get('title') ?? ''),
      content: typeof form.get('content') === 'string' ? String(form.get('content')) : null,
      type: tipoSelecionado,
      // Nota geral não carrega vínculo, mesmo que um tenha sido escolhido antes
      // de a pessoa trocar o tipo.
      related_id: tipoSelecionado === 'general' ? null : vinculo || null,
      file_urls: anexos.map(({ path, name, size, mime }) => ({ path, name, size, mime })),
    };

    setErro('');
    let uploadedFiles: StoredFile[] = [];
    let uploadedFilesPersisted = false;
    try {
      let notaSalva = await salvar.mutateAsync({
        id: editando?.id ?? null,
        dados,
      });
      setEditando(notaSalva);
      let anexosFinais = [...anexos];

      if (arquivosPendentes.length > 0) {
        setEnviandoArquivo(true);
        uploadedFiles = await uploadFiles(arquivosPendentes, {
          type: 'note',
          noteId: notaSalva.id,
        });
        const anexosNovos: NoteFile[] = await Promise.all(
          uploadedFiles.map(async (arquivo) => ({
            ...arquivo,
            view_url: await createSignedFileUrl(arquivo.path),
          })),
        );
        anexosFinais = [...anexos, ...anexosNovos];
        notaSalva = await salvar.mutateAsync({
          id: notaSalva.id,
          dados: {
            ...dados,
            file_urls: anexosFinais.map(({ path, name, size, mime }) => ({
              path,
              name,
              size,
              mime,
            })),
          },
        });
        uploadedFilesPersisted = true;
      }

      uploadedFilesPersisted = true;
      const pathsAtuais = new Set(anexosFinais.map((arquivo) => arquivo.path));
      const removidos = (editando?.files ?? []).filter((arquivo) => !pathsAtuais.has(arquivo.path));
      const cleanup = await Promise.allSettled(
        removidos.map((arquivo) => removeStoredFile(arquivo.path)),
      );
      if (cleanup.some((result) => result.status === 'rejected')) {
        throw new Error('A nota foi salva, mas alguns anexos removidos não puderam ser excluídos.');
      }

      void queryClient.invalidateQueries({ queryKey: ['notes', selectedCompanyId] });
      fechar();
    } catch (error) {
      if (uploadedFiles.length > 0 && !uploadedFilesPersisted) {
        const cleanup = await Promise.allSettled(
          uploadedFiles.map((arquivo) => removeStoredFile(arquivo.path)),
        );
        if (cleanup.some((result) => result.status === 'rejected')) {
          setErro('O envio falhou e alguns arquivos temporários não puderam ser excluídos.');
          void queryClient.invalidateQueries({ queryKey: ['notes', selectedCompanyId] });
          return;
        }
      }
      setErro(error instanceof Error ? error.message : 'Não foi possível salvar a nota.');
      void queryClient.invalidateQueries({ queryKey: ['notes', selectedCompanyId] });
    } finally {
      setEnviandoArquivo(false);
    }
  };

  const confirmarExclusao = (nota: Nota) => {
    setErro('');
    if (window.confirm(`Excluir a nota "${nota.title}"? Essa ação não pode ser desfeita.`)) {
      excluir.mutate(nota.id);
    }
  };

  return (
    <>
      <PageHeader
        title="Notas"
        subtitle={`${notas.length} ${notas.length === 1 ? 'nota registrada' : 'notas registradas'}`}
        actions={
          <button className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }} onClick={() => abrir(null)}>
            <Plus size={18} /> Nova nota
          </button>
        }
      />

      {erro && !aberto && <div className="alert-error">{erro}</div>}

      <div className="toolbar">
        <input
          className="search-input"
          type="search"
          placeholder="Buscar por título ou conteúdo"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar notas"
        />
        <select
          className="search-input"
          style={{ maxWidth: '220px' }}
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          aria-label="Filtrar por tipo"
        >
          <option value="">Todos os tipos</option>
          {TIPOS.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <SkeletonCards count={3} />
      ) : filtradas.length === 0 ? (
        <EmptyState
          icon={<StickyNote size={28} />}
          title={notas.length === 0 ? 'Nenhuma nota ainda' : 'Nada encontrado'}
          description={
            notas.length === 0
              ? 'Use as notas para registrar combinados com o cliente, laudos e fotos de peças. Crie a primeira pelo botão Nova nota.'
              : 'Nenhuma nota corresponde à busca. Tente outro termo ou limpe o filtro de tipo.'
          }
        />
      ) : (
        <div className="grid-cards">
          {filtradas.map((nota) => {
            const arquivos = nota.files ?? [];
            return (
              <article key={nota.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.0625rem' }}>{nota.title}</h3>
                    <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.8125rem' }}>
                      {rotuloTipo(nota.type)} · {formatarData(nota.createdAt)}
                    </p>
                  </div>
                  <div className="card-actions">
                    <button className="icon-btn" onClick={() => abrir(nota)} aria-label={`Editar nota ${nota.title}`}>
                      <Pencil size={16} />
                    </button>
                    <button className="icon-btn danger" onClick={() => confirmarExclusao(nota)} aria-label={`Excluir nota ${nota.title}`}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                {nota.content && (
                  <p style={{ margin: '0.75rem 0 0', fontSize: '0.9375rem', whiteSpace: 'pre-wrap' }}>
                    {nota.content}
                  </p>
                )}

                {arquivos.length > 0 && (
                  <div style={{ marginTop: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    {arquivos.map((arquivo) => (
                      <a
                        key={arquivo.path}
                        href={arquivo.view_url}
                        target="_blank"
                        rel="noreferrer"
                        download={arquivo.name}
                        className="btn-secondary"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.8125rem' }}
                      >
                        <Paperclip size={14} /> {arquivo.name}
                      </a>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {aberto && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={editando ? 'Editar nota' : 'Nova nota'}>
          <div className="card modal">
            <h2>{editando ? 'Editar nota' : 'Nova nota'}</h2>
            {erro && <div className="alert-error">{erro}</div>}

            <form onSubmit={enviar}>
              <div className="form-grid">
                <div className="field full">
                  <label htmlFor="title">Título *</label>
                  <input id="title" name="title" defaultValue={editando?.title} required />
                </div>

                <div className="field">
                  <label htmlFor="type">Tipo</label>
                  <select
                    id="type"
                    name="type"
                    value={tipoSelecionado}
                    onChange={(e) => {
                      const selected = TIPOS.find((item) => item.value === e.target.value);
                      if (selected) setTipoSelecionado(selected.value);
                      // Trocar o tipo invalida o vínculo: uma OS não é um cliente.
                      setVinculo('');
                    }}
                  >
                    {TIPOS.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                {/* Antes isto era um campo de texto pedindo o ID — obrigava a
                    pessoa a achar e colar um UUID de 36 caracteres. */}
                <div className="field">
                  <label htmlFor="related_id">
                    {tipoSelecionado === 'general' ? 'Vínculo' : `${rotuloTipo(tipoSelecionado)} vinculado`}
                  </label>
                  <select
                    id="related_id"
                    name="related_id"
                    value={vinculo}
                    onChange={(e) => setVinculo(e.target.value)}
                    disabled={tipoSelecionado === 'general' || carregandoVinculos}
                  >
                    <option value="">
                      {tipoSelecionado === 'general'
                        ? 'Nota geral, sem vínculo'
                        : carregandoVinculos
                          ? 'Carregando…'
                          : opcoesVinculo.length === 0
                            ? 'Nada cadastrado ainda'
                            : 'Nenhum (opcional)'}
                    </option>
                    {opcoesVinculo.map((opcao) => (
                      <option key={opcao.id} value={opcao.id}>{opcao.rotulo}</option>
                    ))}
                  </select>
                </div>

                <div className="field full">
                  <label htmlFor="content">Conteúdo</label>
                  <textarea id="content" name="content" rows={5} defaultValue={editando?.content ?? ''} />
                </div>

                <div className="field full">
                  <label htmlFor="anexos">Anexos</label>
                  <input
                    id="anexos"
                    type="file"
                    multiple
                    onChange={(e) => enviarArquivos(e.target.files)}
                    disabled={enviandoArquivo}
                  />
                  {enviandoArquivo && (
                    <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>Enviando…</p>
                  )}
                  {(anexos.length > 0 || arquivosPendentes.length > 0) && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                      {anexos.map((arquivo, i) => (
                        <span
                          key={arquivo.path}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', padding: '0.25rem 0.5rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', fontSize: '0.8125rem' }}
                        >
                          <Paperclip size={14} /> {arquivo.name}
                          <button
                            type="button"
                            onClick={() => setAnexos((a) => a.filter((x) => x.path !== arquivo.path))}
                            aria-label={`Remover anexo ${i + 1}`}
                            style={{ display: 'flex', color: 'var(--status-cancelled)' }}
                          >
                            <X size={14} />
                          </button>
                        </span>
                      ))}
                      {arquivosPendentes.map((arquivo, index) => (
                        <span
                          key={`${arquivo.name}-${index}`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', padding: '0.25rem 0.5rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', fontSize: '0.8125rem' }}
                        >
                          <Paperclip size={14} /> {arquivo.name}
                          <button
                            type="button"
                            onClick={() => setArquivosPendentes((atuais) => atuais.filter((_, i) => i !== index))}
                            aria-label={`Remover arquivo pendente ${index + 1}`}
                            style={{ display: 'flex', color: 'var(--status-cancelled)' }}
                          >
                            <X size={14} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={fechar}>Cancelar</button>
                <button type="submit" className="btn-primary" disabled={salvar.isPending || enviandoArquivo}>
                  {salvar.isPending ? 'Salvando…' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default Notes;
