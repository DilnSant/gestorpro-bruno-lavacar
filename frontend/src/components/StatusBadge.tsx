const ROTULOS: Record<string, string> = {
  // Ordem de serviço (Estética Automotiva)
  pending: 'Aguardando (Na Fila)',
  in_progress: 'Em andamento (No Box)',
  waiting_parts: 'Aguardando Produto',
  completed: 'Finalizada (Pronto)',
  delivered: 'Finalizada (Entregue)',
  cancelled: 'Cancelada',
  // Orçamento
  draft: 'Aberto',
  sent: 'Aberto',
  approved: 'Aprovado',
  rejected: 'Reprovado',
  converted: 'Convertido em OS',
};

const CLASSES_COR: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  in_progress: 'bg-sky-100 text-sky-800 border-sky-200',
  waiting_parts: 'bg-amber-100 text-amber-800 border-amber-200',
  completed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  delivered: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  cancelled: 'bg-red-100 text-red-700 border-red-200',
  draft: 'bg-amber-100 text-amber-800 border-amber-200',
  sent: 'bg-amber-100 text-amber-800 border-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-red-100 text-red-700 border-red-200',
  converted: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

const StatusBadge = ({ status }: { status: string }) => {
  const cor = CLASSES_COR[status] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cor}`}
      data-status={status}
    >
      {ROTULOS[status] ?? status}
    </span>
  );
};

export const rotuloStatus = (status: string) => ROTULOS[status] ?? status;

export default StatusBadge;
