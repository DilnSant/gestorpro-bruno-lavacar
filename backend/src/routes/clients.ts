import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { empresaDaRequisicao, rotaDaEmpresa } from '../middleware/authMiddleware';

const router = Router();

// Aplica o middleware em todas as rotas de clientes
router.use(rotaDaEmpresa);

// Só estes campos vêm do cliente. Antes era `...req.body` espalhado direto no
// Prisma, o que deixava a requisição definir `id`, `createdAt` e — no PUT, que
// não reaplicava o company_id — mover o registro para outra empresa.
// `name` é obrigatório no schema e não aceita null; os demais são opcionais e
// podem ser limpos com null.
const CAMPOS_OPCIONAIS = ['cpf_cnpj', 'phone', 'email', 'address', 'notes'] as const;

type DadosCliente = { name?: string } & Partial<
  Record<(typeof CAMPOS_OPCIONAIS)[number], string | null>
>;

function extrairCampos(body: unknown): DadosCliente {
  const dados: DadosCliente = {};
  if (typeof body !== 'object' || body === null) return dados;
  const origem = body as Record<string, unknown>;

  if (typeof origem.name === 'string') {
    dados.name = origem.name.trim();
  }

  for (const campo of CAMPOS_OPCIONAIS) {
    const valor = origem[campo];
    if (valor === undefined) continue;
    if (valor === null) {
      dados[campo] = null;
    } else if (typeof valor === 'string') {
      dados[campo] = valor.trim();
    }
  }
  return dados;
}

router.get('/', async (req, res) => {
  const clients = await prisma.client.findMany({
    where: { company_id: empresaDaRequisicao(req) },
    include: {
      vehicles: { orderBy: { plate: 'asc' } },
    },
    orderBy: { name: 'asc' },
  });
  res.json(clients);
});

router.post('/', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const dados = extrairCampos(req.body);

  if (!dados.name) {
    return res.status(400).json({ error: 'O nome do cliente é obrigatório.' });
  }

  const veiculoBruto = (req.body as Record<string, unknown>)?.vehicle as
    | Record<string, unknown>
    | undefined;
  const placaBruta =
    typeof veiculoBruto?.plate === 'string'
      ? veiculoBruto.plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
      : '';

  try {
    const client = await prisma.$transaction(async (tx) => {
      const criado = await tx.client.create({
        data: { ...dados, name: dados.name!, company_id: companyId },
      });

      if (placaBruta) {
        await tx.vehicle.create({
          data: {
            company_id: companyId,
            client_id: criado.id,
            plate: placaBruta,
            model: typeof veiculoBruto?.model === 'string' ? veiculoBruto.model.trim() || null : null,
            brand: typeof veiculoBruto?.brand === 'string' ? veiculoBruto.brand.trim() || null : null,
            color: typeof veiculoBruto?.color === 'string' ? veiculoBruto.color.trim() || null : null,
            porte: typeof veiculoBruto?.porte === 'string' ? veiculoBruto.porte.trim() || null : null,
          },
        });
      }

      return tx.client.findUnique({
        where: { id: criado.id },
        include: { vehicles: true },
      });
    });
    res.status(201).json(client);
  } catch (error) {
    res.status(400).json({ error: 'Não foi possível cadastrar o cliente.' });
  }
});

router.post('/import', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const linhas = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (linhas.length === 0) {
    return res.status(400).json({ error: 'Nenhuma linha encontrada para importar.' });
  }

  let importados = 0;
  let ignorados = 0;

  for (const linha of linhas) {
    if (typeof linha !== 'object' || linha === null) {
      ignorados++;
      continue;
    }
    const r = linha as Record<string, unknown>;
    const nome = typeof r.name === 'string' ? r.name.trim() : '';
    if (!nome) {
      ignorados++;
      continue;
    }

    const telefone = typeof r.phone === 'string' ? r.phone.trim() || null : null;
    const observacoes = typeof r.notes === 'string' ? r.notes.trim() || null : null;
    const placa =
      typeof r.plate === 'string' ? r.plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const modelo = typeof r.vehicle === 'string' ? r.vehicle.trim() || null : null;
    const cor = typeof r.color === 'string' ? r.color.trim() || null : null;
    const porte = typeof r.porte === 'string' ? r.porte.trim() || null : null;

    try {
      await prisma.$transaction(async (tx) => {
        const cliente = await tx.client.create({
          data: {
            company_id: companyId,
            name: nome,
            phone: telefone,
            notes: observacoes,
          },
        });
        if (placa) {
          const existePlaca = await tx.vehicle.findUnique({
            where: { company_id_plate: { company_id: companyId, plate: placa } },
          });
          if (!existePlaca) {
            await tx.vehicle.create({
              data: {
                company_id: companyId,
                client_id: cliente.id,
                plate: placa,
                model: modelo,
                color: cor,
                porte,
              },
            });
          }
        }
      });
      importados++;
    } catch {
      ignorados++;
    }
  }

  res.json({ imported: importados, skipped: ignorados });
});

router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const dados = extrairCampos(req.body);

  if (dados.name !== undefined && !dados.name) {
    return res.status(400).json({ error: 'O nome do cliente não pode ficar em branco.' });
  }

  // updateMany em vez de update: o `where` composto garante que só uma linha da
  // própria empresa é alcançada, e o count permite responder 404 em vez de vazar
  // a existência de um cliente de outra empresa.
  //
  // O try/catch existe porque o POST já mapeava P2002 para 400 e o PUT não —
  // a mesma violação de unicidade devolvia 500 conforme o verbo.
  let count: number;
  try {
    ({ count } = await prisma.client.updateMany({
      where: { id, company_id: empresaDaRequisicao(req) },
      data: dados,
    }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(409).json({ error: 'Já existe outro cliente com esse CPF ou CNPJ.' });
    }
    return res.status(400).json({ error: 'Não foi possível atualizar o cliente.' });
  }

  if (count === 0) {
    return res.status(404).json({ error: 'Cliente não encontrado.' });
  }

  const client = await prisma.client.findFirst({ where: { id, company_id: empresaDaRequisicao(req) } });
  res.json(client);
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  const { count } = await prisma.client.deleteMany({
    where: { id, company_id: empresaDaRequisicao(req) },
  });

  if (count === 0) {
    return res.status(404).json({ error: 'Cliente não encontrado.' });
  }

  res.status(204).send();
});

export default router;
