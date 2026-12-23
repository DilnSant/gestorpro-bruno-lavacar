import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getCompany, saveCompany } from '../lib/services/company';
import {
  createSignedFileUrl,
  removeStoredFile,
  uploadFiles,
} from '../lib/services/storage';
import { useCompany } from '../context/CompanyContext';
import PageHeader from '../components/PageHeader';

const CompanySettings = () => {
  const queryClient = useQueryClient();
  const { selectedCompanyId } = useCompany();
  const scope = selectedCompanyId ? { targetCompanyId: selectedCompanyId } : undefined;
  // Duas variáveis de propósito: a referência que se persiste e a URL assinada
  // que se renderiza. Confundi-las grava no banco um link que expira.
  const [logoRef, setLogoRef] = useState<string | null>(null);
  const [logoView, setLogoView] = useState<string | null>(null);
  const [cor, setCor] = useState('#22C55E');
  const [enviandoLogo, setEnviandoLogo] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  const { data: empresa, isLoading } = useQuery({
    queryKey: ['company', selectedCompanyId],
    queryFn: () => getCompany(scope),
  });

  useEffect(() => {
    if (empresa) {
      setLogoRef(empresa.logo_url);
      setLogoView(empresa.logo_view_url);
      setCor(empresa.primary_color || '#22C55E');
    }
  }, [empresa]);

  const salvar = useMutation({
    mutationFn: async (dados: Parameters<typeof saveCompany>[0]) => {
      const atualizada = await saveCompany(dados, scope);
      if (empresa?.logo_storage_key && empresa.logo_storage_key !== atualizada.logo_storage_key) {
        await removeStoredFile(empresa.logo_storage_key);
      }
      return atualizada;
    },
    onSuccess: (atualizada) => {
      // A cor primária é uma CSS custom property — aplicar já evita o usuário
      // precisar recarregar para ver o efeito.
      document.documentElement.style.setProperty('--primary-color', atualizada.primary_color);
      setSucesso('Dados da empresa salvos.');
      setErro('');
    },
    onError: (e) => {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
      setSucesso('');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', selectedCompanyId] });
    },
  });

  const enviarLogo = async (arquivos: FileList | null) => {
    if (!arquivos || arquivos.length === 0) return;
    setErro('');
    setEnviandoLogo(true);
    let caminhoEnviado: string | null = null;
    try {
      const [file] = await uploadFiles([arquivos[0]!], {
        type: 'company_logo',
        ...(selectedCompanyId ? { companyId: selectedCompanyId } : {}),
      });
      if (!file) throw new Error('O armazenamento não retornou o arquivo enviado.');
      caminhoEnviado = file.path;
      const viewUrl = await createSignedFileUrl(file.path);
      setLogoRef(file.path);
      setLogoView(viewUrl);
    } catch (e) {
      if (caminhoEnviado) {
        try {
          await removeStoredFile(caminhoEnviado);
        } catch {
          setErro('O link da logo não pôde ser gerado e o arquivo temporário não pôde ser excluído.');
          return;
        }
      }
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a logo.');
    } finally {
      setEnviandoLogo(false);
    }
  };

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSucesso('');
    const form = new FormData(e.currentTarget);
    salvar.mutate({
      name: String(form.get('name') ?? ''),
      trade_name: formText(form.get('trade_name')),
      legal_name: formText(form.get('legal_name')),
      slogan: formText(form.get('slogan')),
      phone: formText(form.get('phone')),
      email: formText(form.get('email')),
      cnpj: formText(form.get('cnpj')),
      address: formText(form.get('address')),
      city_state: formText(form.get('city_state')),
      website: formText(form.get('website')),
      instagram: formText(form.get('instagram')),
      facebook: formText(form.get('facebook')),
      primary_color: cor,
      logo_storage_key: logoRef,
    });
  };

  if (isLoading) return <p>Carregando dados da empresa…</p>;

  return (
    <>
      <PageHeader title="Configurações da empresa" subtitle="Estes dados aparecem nos seus documentos" />

      <form onSubmit={enviar}>
        <div className="card">
          {erro && <div className="alert-error">{erro}</div>}
          {sucesso && <div className="alert-success">{sucesso}</div>}

          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Nome da empresa *</label>
              <input id="name" name="name" defaultValue={empresa?.name ?? 'Bruno Lava Car — Estética Automotiva'} required />
            </div>

            <div className="field">
              <label htmlFor="slogan">Slogan</label>
              <input id="slogan" name="slogan" defaultValue={empresa?.slogan ?? 'Estética Automotiva'} />
            </div>

            <div className="field">
              <label htmlFor="trade_name">Nome fantasia</label>
              <input id="trade_name" name="trade_name" defaultValue={empresa?.trade_name ?? ''} />
            </div>

            <div className="field">
              <label htmlFor="legal_name">Razão social</label>
              <input id="legal_name" name="legal_name" defaultValue={empresa?.legal_name ?? ''} />
            </div>

            <div className="field">
              <label htmlFor="phone">Telefone / WhatsApp</label>
              <input id="phone" name="phone" defaultValue={empresa?.phone ?? ''} placeholder="(48) 99999-9999" />
            </div>

            <div className="field">
              <label htmlFor="city_state">Cidade / UF</label>
              <input id="city_state" name="city_state" defaultValue={empresa?.city_state ?? 'Florianópolis / SC'} />
            </div>

            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input id="email" name="email" type="email" defaultValue={empresa?.email ?? ''} />
            </div>

            <div className="field">
              <label htmlFor="cnpj">CNPJ</label>
              <input id="cnpj" name="cnpj" defaultValue={empresa?.cnpj ?? ''} />
            </div>

            <div className="field">
              <label htmlFor="website">Site Oficial</label>
              <input id="website" name="website" defaultValue={empresa?.website ?? 'https://www.brunolavacar.com.br/'} />
            </div>

            <div className="field">
              <label htmlFor="instagram">Instagram</label>
              <input id="instagram" name="instagram" defaultValue={empresa?.instagram ?? '@bruno_lavacar'} />
            </div>

            <div className="field">
              <label htmlFor="facebook">Facebook</label>
              <input id="facebook" name="facebook" defaultValue={empresa?.facebook ?? '/brunolavacarfloripa'} />
            </div>

            <div className="field">
              <label htmlFor="primary_color">Cor principal</label>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  id="primary_color"
                  type="color"
                  value={cor}
                  onChange={(e) => setCor(e.target.value)}
                  style={{ width: '56px', height: '42px', padding: '0.25rem' }}
                />
                <input
                  value={cor}
                  onChange={(e) => setCor(e.target.value)}
                  pattern="#[0-9a-fA-F]{6}"
                  aria-label="Cor principal em hexadecimal"
                />
              </div>
            </div>

            <div className="field full">
              <label htmlFor="address">Endereço</label>
              <input id="address" name="address" defaultValue={empresa?.address ?? ''} />
            </div>

            <div className="field full">
              <label htmlFor="logo">Logo</label>
              {logoView && (
                <img
                  src={logoView}
                  alt="Logo da empresa"
                  style={{ maxWidth: '160px', maxHeight: '80px', objectFit: 'contain', marginBottom: '0.5rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '0.5rem' }}
                />
              )}
              <input
                id="logo"
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                onChange={(e) => enviarLogo(e.target.files)}
                disabled={enviandoLogo}
              />
              {enviandoLogo && (
                <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>Enviando…</p>
              )}
              {logoRef && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ alignSelf: 'flex-start', marginTop: '0.5rem' }}
                  onClick={() => {
                    setLogoRef(null);
                    setLogoView(null);
                  }}
                >
                  Remover logo
                </button>
              )}
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={salvar.isPending || enviandoLogo}>
              {salvar.isPending ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </div>
      </form>
    </>
  );
};

export default CompanySettings;

function formText(value: FormDataEntryValue | null) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
