import { Router } from 'express';
import { prisma } from '../prisma';
import { empresaDaRequisicao, rotaDaEmpresa } from '../middleware/authMiddleware';

const router = Router();
router.use(rotaDaEmpresa);

function extrairDadosMembro(body: unknown) {
  const origem = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const dados: {
    name?: string;
    role?: string;
    phone?: string | null;
    commission_percent?: number;
    active?: boolean;
  } = {};

  if (typeof origem.name === 'string') dados.name = origem.name.trim();
  if (typeof origem.role === 'string') dados.role = origem.role.trim();
  if (origem.phone === null) dados.phone = null;
  else if (typeof origem.phone === 'string') dados.phone = origem.phone.trim() || null;

  if (origem.commission_percent !== undefined) {
    const pct = Number(origem.commission_percent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return { __erro: 'O percentual de comissão deve estar entre 0 e 100.' } as const;
    }
    dados.commission_percent = pct;
  }

  if (typeof origem.active === 'boolean') dados.active = origem.active;

  return dados;
}

router.get('/', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const apenasAtivos = req.query.active === 'true';

  const membros = await prisma.teamMember.findMany({
    where: {
      company_id: companyId,
      ...(apenasAtivos ? { active: true } : {}),
    },
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
  });
  res.json(membros);
});

router.post('/', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const dados = extrairDadosMembro(req.body);
  if ('__erro' in dados) return res.status(400).json({ error: dados.__erro });

  if (!dados.name || !dados.role) {
    return res.status(400).json({ error: 'Nome e função do responsável são obrigatórios.' });
  }

  const membro = await prisma.teamMember.create({
    data: {
      company_id: companyId,
      name: dados.name,
      role: dados.role,
      phone: dados.phone ?? null,
      commission_percent: dados.commission_percent ?? 0,
      active: dados.active ?? true,
    },
  });
  res.status(201).json(membro);
});

router.put('/:id', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const dados = extrairDadosMembro(req.body);
  if ('__erro' in dados) return res.status(400).json({ error: dados.__erro });

  if (dados.name !== undefined && !dados.name) {
    return res.status(400).json({ error: 'O nome não pode ficar em branco.' });
  }
  if (dados.role !== undefined && !dados.role) {
    return res.status(400).json({ error: 'A função não pode ficar em branco.' });
  }

  const { count } = await prisma.teamMember.updateMany({
    where: { id: req.params.id, company_id: companyId },
    data: dados,
  });

  if (count === 0) return res.status(404).json({ error: 'Responsável não encontrado.' });

  const atualizado = await prisma.teamMember.findFirst({
    where: { id: req.params.id, company_id: companyId },
  });
  res.json(atualizado);
});

router.delete('/:id', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const { count } = await prisma.teamMember.deleteMany({
    where: { id: req.params.id, company_id: companyId },
  });
  if (count === 0) return res.status(404).json({ error: 'Responsável não encontrado.' });
  res.status(204).send();
});

export default router;
