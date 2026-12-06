import { Router } from 'express';
import { prisma } from '../prisma';
import { paraCentavos, paraReais } from '../lib/dinheiro';
import { garantirCatalogoInicial } from '../lib/seedBrunoLavaCar';
import { empresaDaRequisicao, rotaDaEmpresa } from '../middleware/authMiddleware';

const router = Router();
router.use(rotaDaEmpresa);

function serializarCatalogo(item: {
  id: string;
  company_id: string;
  name: string;
  type: string;
  category: string;
  description: string | null;
  unit_price_cents: number;
  stock_quantity: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: item.id,
    company_id: item.company_id,
    name: item.name,
    type: item.type,
    category: item.category,
    description: item.description,
    unit_price: paraReais(item.unit_price_cents),
    unit_price_cents: item.unit_price_cents,
    stock_quantity: item.stock_quantity,
    active: item.active,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function extrairDadosCatalogo(body: unknown) {
  const origem = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const dados: {
    name?: string;
    type?: string;
    category?: string;
    description?: string | null;
    unit_price_cents?: number;
    stock_quantity?: number;
    active?: boolean;
  } = {};

  if (typeof origem.name === 'string') dados.name = origem.name.trim();
  if (typeof origem.type === 'string') {
    const t = origem.type.trim().toLowerCase();
    if (t !== 'servico' && t !== 'produto') {
      return { __erro: 'Tipo inválido. Use "servico" ou "produto".' } as const;
    }
    dados.type = t;
  }
  if (typeof origem.category === 'string') dados.category = origem.category.trim() || 'Geral';
  if (origem.description === null) dados.description = null;
  else if (typeof origem.description === 'string') dados.description = origem.description.trim() || null;

  if (origem.unit_price !== undefined || origem.unit_price_cents !== undefined) {
    const cents =
      origem.unit_price_cents !== undefined
        ? Number(origem.unit_price_cents)
        : paraCentavos(origem.unit_price);
    if (cents === null || !Number.isSafeInteger(cents) || cents < 0) {
      return { __erro: 'Valor unitário inválido.' } as const;
    }
    dados.unit_price_cents = Math.round(cents);
  }

  if (origem.stock_quantity !== undefined) {
    const qty = Number(origem.stock_quantity);
    if (!Number.isInteger(qty) || qty < 0) {
      return { __erro: 'Quantidade em estoque inválida.' } as const;
    }
    dados.stock_quantity = qty;
  }

  if (typeof origem.active === 'boolean') dados.active = origem.active;

  return dados;
}

router.get('/', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  await garantirCatalogoInicial(companyId);

  const tipo = typeof req.query.type === 'string' ? req.query.type : undefined;
  const itens = await prisma.catalogItem.findMany({
    where: {
      company_id: companyId,
      ...(tipo === 'servico' || tipo === 'produto' ? { type: tipo } : {}),
    },
    orderBy: [{ type: 'asc' }, { category: 'asc' }, { name: 'asc' }],
  });

  res.json(itens.map(serializarCatalogo));
});

router.post('/', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const dados = extrairDadosCatalogo(req.body);
  if ('__erro' in dados) return res.status(400).json({ error: dados.__erro });

  if (!dados.name) {
    return res.status(400).json({ error: 'O nome do serviço ou produto é obrigatório.' });
  }

  const criado = await prisma.catalogItem.create({
    data: {
      company_id: companyId,
      name: dados.name,
      type: dados.type ?? 'servico',
      category: dados.category ?? 'Lavagem',
      description: dados.description ?? null,
      unit_price_cents: dados.unit_price_cents ?? 0,
      stock_quantity: dados.stock_quantity ?? 0,
      active: dados.active ?? true,
    },
  });

  res.status(201).json(serializarCatalogo(criado));
});

router.put('/:id', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const dados = extrairDadosCatalogo(req.body);
  if ('__erro' in dados) return res.status(400).json({ error: dados.__erro });

  if (dados.name !== undefined && !dados.name) {
    return res.status(400).json({ error: 'O nome não pode ficar em branco.' });
  }

  const { count } = await prisma.catalogItem.updateMany({
    where: { id: req.params.id, company_id: companyId },
    data: dados,
  });

  if (count === 0) return res.status(404).json({ error: 'Item do catálogo não encontrado.' });

  const atualizado = await prisma.catalogItem.findFirst({
    where: { id: req.params.id, company_id: companyId },
  });
  res.json(atualizado ? serializarCatalogo(atualizado) : null);
});

router.delete('/:id', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const { count } = await prisma.catalogItem.deleteMany({
    where: { id: req.params.id, company_id: companyId },
  });
  if (count === 0) return res.status(404).json({ error: 'Item do catálogo não encontrado.' });
  res.status(204).send();
});

export default router;
