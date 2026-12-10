import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import DocumentForm, { type DocumentFormPayload } from '../components/DocumentForm';
import { getQuote, saveQuote } from '../lib/services/quotes';
import { useCompany } from '../context/CompanyContext';
import PageHeader from '../components/PageHeader';

const STATUS = [
  { value: 'draft', label: 'Aberto' },
  { value: 'approved', label: 'Aprovado' },
  { value: 'rejected', label: 'Reprovado' },
];

const CAMPOS_DATA = [{ name: 'valid_until', label: 'Válido até' }];

const QuoteForm = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { user, selectedCompanyId } = useCompany();
  const targetCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;
  const editando = Boolean(id);

  const { data: orcamento, isLoading } = useQuery({
    queryKey: ['quote', id],
    queryFn: () => getQuote(id!),
    enabled: editando,
  });

  if (editando && isLoading) return <p>Carregando orçamento…</p>;

  // Um orçamento convertido virou OS: editá-lo faria o documento divergir da
  // ordem que ele originou, então a tela abre em leitura.
  const convertido = orcamento?.status === 'converted';

  const salvar = async (dados: DocumentFormPayload) => {
    const salvo = await saveQuote(id ?? null, dados, targetCompanyId);
    queryClient.invalidateQueries({ queryKey: ['quotes'] });
    return salvo;
  };

  return (
    <>
      <PageHeader
        title={editando ? `Orçamento ${orcamento?.quote_number ?? ''}` : 'Novo orçamento'}
        subtitle={editando ? undefined : 'O número é gerado automaticamente ao salvar.'}
      />
      <DocumentForm
        titulo="Dados do orçamento"
        documento={orcamento}
        statusOpcoes={
          convertido ? [...STATUS, { value: 'converted', label: 'Convertido em OS' }] : STATUS
        }
        camposData={CAMPOS_DATA}
        somenteLeitura={convertido}
        aviso={
          convertido
            ? 'Este orçamento já virou ordem de serviço e por isso não pode mais ser alterado.'
            : undefined
        }
        onSalvar={salvar}
        voltarPara="/orcamentos"
      />
    </>
  );
};

export default QuoteForm;
