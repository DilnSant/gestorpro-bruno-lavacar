import { prisma } from '../prisma';

export const SERVICOS_OFICIAIS_BRUNO_LAVACAR = [
  {
    name: 'Lavagem Simples / Convencional',
    type: 'servico',
    category: 'Lavagem',
    description: 'Limpeza externa completa, aspiração interna e pretinho nos pneus.',
    unit_price_cents: 6000, // R$ 60,00
  },
  {
    name: 'Lavagem Técnica / Detalhada',
    type: 'servico',
    category: 'Lavagem',
    description:
      'Limpeza minuciosa de cantos, emblemas, caixa de rodas, pincelamento interno e condicionamento de plásticos.',
    unit_price_cents: 12000, // R$ 120,00
  },
  {
    name: 'Higienização Interna Completa',
    type: 'servico',
    category: 'Higienização',
    description:
      'Limpeza profunda de bancos em tecido ou couro, teto, carpetes, painel e portas.',
    unit_price_cents: 28000, // R$ 280,00
  },
  {
    name: 'Hidratação de Bancos de Couro',
    type: 'servico',
    category: 'Higienização',
    description:
      'Limpeza e aplicação de condicionador hidratante para evitar ressecamento e rachaduras.',
    unit_price_cents: 14000, // R$ 140,00
  },
  {
    name: 'Polimento Técnico / Comercial',
    type: 'servico',
    category: 'Polimento',
    description:
      'Remoção de riscos superficiais, marcas de boina e restauração do brilho da pintura.',
    unit_price_cents: 45000, // R$ 450,00
  },
  {
    name: 'Vitrificação de Pintura (Ceramic Coating)',
    type: 'servico',
    category: 'Proteção',
    description:
      'Proteção cerâmica de alta durabilidade contra raios UV, seiva e intempéries.',
    unit_price_cents: 95000, // R$ 950,00
  },
  {
    name: 'Cristalização / Enceramento Técnico',
    type: 'servico',
    category: 'Proteção',
    description:
      'Proteção de pintura com cera de carnaúba/selante sintético e brilho intenso.',
    unit_price_cents: 18000, // R$ 180,00
  },
  {
    name: 'Limpeza Técnica de Motor',
    type: 'servico',
    category: 'Lavagem',
    description:
      'Lavagem segura sem excesso de água e verniz de proteção nos componentes.',
    unit_price_cents: 11000, // R$ 110,00
  },
  {
    name: 'Oxi-Sanitização / Higienização de Ar-Condicionado',
    type: 'servico',
    category: 'Oxi-Sanitização',
    description:
      'Eliminação de fungos, bactérias e odores internos com ozônio.',
    unit_price_cents: 13000, // R$ 130,00
  },
  {
    name: 'Cristalização de Para-brisa / Vidros',
    type: 'servico',
    category: 'Proteção',
    description: 'Repelência à água e remoção de chuva ácida.',
    unit_price_cents: 9000, // R$ 90,00
  },
  {
    name: 'Revitalização de Faróis',
    type: 'servico',
    category: 'Polimento',
    description: 'Lixamento técnico, polimento e proteção UV para lentes amareladas.',
    unit_price_cents: 12000, // R$ 120,00
  },
] as const;

/**
 * Popula automaticamente os 11 serviços oficiais da Bruno Lava Car
 * para uma empresa caso o catálogo dela ainda esteja vazio.
 */
export async function garantirCatalogoInicial(companyId: string): Promise<void> {
  const existente = await prisma.catalogItem.count({
    where: { company_id: companyId },
  });

  if (existente > 0) return;

  await prisma.catalogItem.createMany({
    data: SERVICOS_OFICIAIS_BRUNO_LAVACAR.map((item) => ({
      company_id: companyId,
      name: item.name,
      type: item.type,
      category: item.category,
      description: item.description,
      unit_price_cents: item.unit_price_cents,
      stock_quantity: 0,
      active: true,
    })),
  });
}
