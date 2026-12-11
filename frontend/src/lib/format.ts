export const formatarMoeda = (value: number | null | undefined) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value ?? 0);

export const formatarData = (value: string | Date | null | undefined) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('pt-BR');
};

export function whatsappUrl(
  telefone: string | null | undefined,
  mensagem: string,
): string {
  const digitos = (telefone ?? '').replace(/\D/g, '');
  const numero = digitos.startsWith('55') ? digitos : digitos ? `55${digitos}` : '';
  const texto = encodeURIComponent(mensagem);
  return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
}
