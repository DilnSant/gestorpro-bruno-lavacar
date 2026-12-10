import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import DocumentForm, { type DocumentFormPayload } from '../components/DocumentForm';
import { createServiceOrder, getServiceOrder, updateServiceOrder } from '../lib/services/serviceOrders';
import { useCompany } from '../context/CompanyContext';
import PageHeader from '../components/PageHeader';

const STATUS = [
  { value: 'pending', label: 'Aguardando (Na Fila)' },
  { value: 'in_progress', label: 'Em andamento (No Box)' },
  { value: 'waiting_parts', label: 'Aguardando peças' },
  { value: 'completed', label: 'Finalizada (Pronto)' },
  { value: 'delivered', label: 'Finalizada (Entregue)' },
  { value: 'cancelled', label: 'Cancelada' },
];

const CAMPOS_DATA = [
  { name: 'entry_date', label: 'Entrada' },
  { name: 'estimated_date', label: 'Previsão de entrega' },
  { name: 'completion_date', label: 'Conclusão' },
];

const ServiceOrderForm = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, selectedCompanyId } = useCompany();
  const targetCompanyId = user?.role === 'platform_admin' ? selectedCompanyId : null;

  const deQuoteId = params.get('from_quote_id');
  const editando = Boolean(id);
  const convertendo = Boolean(deQuoteId) && !editando;

  const [erroConversao, setErroConversao] = useState('');
  // A conversão cria uma OS no servidor. Sem esta trava, o StrictMode do React
  // (que monta o efeito duas vezes em desenvolvimento) geraria duas ordens.
  const jaConverteu = useRef(false);

  const { data: ordem, isLoading } = useQuery({
    queryKey: ['service-order', id],
    queryFn: () => getServiceOrder(id!),
    enabled: editando,
  });

  useEffect(() => {
    if (!convertendo || jaConverteu.current) return;
    jaConverteu.current = true;

    api
      .post<{ id: string }>(`/api/quotes/${deQuoteId}/convert`)
      .then((nova) => {
        queryClient.invalidateQueries({ queryKey: ['quotes'] });
        queryClient.invalidateQueries({ queryKey: ['service-orders'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        navigate(`/service-orders/${nova.id}`, { replace: true });
      })
      .catch((e) => setErroConversao(e instanceof Error ? e.message : 'Não foi possível converter.'));
  }, [convertendo, deQuoteId, navigate, queryClient]);

  if (convertendo) {
    return (
      <>
        <PageHeader title="Converter orçamento" />
        {erroConversao ? (
          <>
            <div className="alert-error">{erroConversao}</div>
            <button className="btn-secondary" onClick={() => navigate('/quotes')}>
              Voltar aos orçamentos
            </button>
          </>
        ) : (
          <p>Convertendo orçamento em ordem de serviço…</p>
        )}
      </>
    );
  }

  if (editando && isLoading) return <p>Carregando ordem de serviço…</p>;

  const salvar = async (dados: DocumentFormPayload) => {
    const salva = editando
      ? await updateServiceOrder(id!, dados)
      : await createServiceOrder(dados, targetCompanyId);
    queryClient.invalidateQueries({ queryKey: ['service-orders'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    return salva;
  };

  return (
    <>
      <PageHeader
        title={editando ? `Ordem de serviço ${ordem?.order_number ?? ''}` : 'Nova ordem de serviço'}
        subtitle={editando ? undefined : 'O número é gerado automaticamente ao salvar.'}
      />
      <DocumentForm
        titulo="Dados da ordem"
        documento={ordem}
        statusOpcoes={STATUS}
        camposData={CAMPOS_DATA}
        mostrarResponsaveis={true}
        somenteLeitura={editando && user?.role === 'staff'}
        onSalvar={salvar}
        voltarPara="/ordens-servico"
      />
    </>
  );
};

export default ServiceOrderForm;
