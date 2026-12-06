import { Router } from 'express';
import { prisma } from '../prisma';
import { paraReais } from '../lib/dinheiro';
import { empresaDaRequisicao, rotaDaEmpresa } from '../middleware/authMiddleware';

const router = Router();
router.use(rotaDaEmpresa);

const STATUS_FINALIZADOS = ['completed', 'delivered'];

function intervaloMes(monthRaw: unknown, yearRaw: unknown) {
  const agora = new Date();
  const mes = Number(monthRaw) || agora.getMonth() + 1;
  const ano = Number(yearRaw) || agora.getFullYear();

  const inicio = new Date(ano, mes - 1, 1, 0, 0, 0, 0);
  const fim = new Date(ano, mes, 1, 0, 0, 0, 0);
  return { mes, ano, inicio, fim };
}

router.get('/commissions', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const teamMemberId = typeof req.query.teamMemberId === 'string' ? req.query.teamMemberId : '';
  const { mes, ano, inicio, fim } = intervaloMes(req.query.month, req.query.year);

  const responsavel = teamMemberId
    ? await prisma.teamMember.findFirst({
        where: { id: teamMemberId, company_id: companyId },
      })
    : null;

  if (teamMemberId && !responsavel) {
    return res.status(404).json({ error: 'Responsável não encontrado.' });
  }

  const ordens = await prisma.serviceOrder.findMany({
    where: {
      company_id: companyId,
      status: { in: STATUS_FINALIZADOS },
      OR: [
        { completion_date: { gte: inicio, lt: fim } },
        { completion_date: null, entry_date: { gte: inicio, lt: fim } },
        { completion_date: null, entry_date: null, createdAt: { gte: inicio, lt: fim } },
      ],
      ...(teamMemberId
        ? {
            responsibles: {
              some: { team_member_id: teamMemberId },
            },
          }
        : {}),
    },
    include: {
      responsibles: { include: { team_member: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const percentual = responsavel ? responsavel.commission_percent : 0;
  let faturamentoCents = 0;

  const lista = ordens.map((os) => {
    faturamentoCents += os.total_amount_cents;
    const comissaoCents = Math.round((os.total_amount_cents * percentual) / 100);
    return {
      id: os.id,
      order_number: os.order_number,
      client_name: os.client_name_snapshot,
      vehicle_plate: os.vehicle_plate_snapshot,
      vehicle_desc: os.vehicle_desc_snapshot,
      status: os.status,
      date: os.completion_date ?? os.entry_date ?? os.createdAt,
      total_amount: paraReais(os.total_amount_cents),
      commission_amount: paraReais(comissaoCents),
      responsibles: os.responsibles.map((r) => ({
        id: r.team_member.id,
        name: r.team_member.name,
        role: r.team_member.role,
        commission_percent: r.team_member.commission_percent,
      })),
    };
  });

  const totalComissaoCents = Math.round((faturamentoCents * percentual) / 100);

  res.json({
    month: mes,
    year: ano,
    responsible: responsavel,
    orders_count: lista.length,
    total_revenue: paraReais(faturamentoCents),
    total_commission: paraReais(totalComissaoCents),
    orders: lista,
  });
});

router.get('/monthly-closing', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const { mes, ano, inicio, fim } = intervaloMes(req.query.month, req.query.year);

  const ordens = await prisma.serviceOrder.findMany({
    where: {
      company_id: companyId,
      status: { in: STATUS_FINALIZADOS },
      OR: [
        { completion_date: { gte: inicio, lt: fim } },
        { completion_date: null, entry_date: { gte: inicio, lt: fim } },
        { completion_date: null, entry_date: null, createdAt: { gte: inicio, lt: fim } },
      ],
    },
    include: {
      responsibles: { include: { team_member: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const totalCents = ordens.reduce((acc, os) => acc + os.total_amount_cents, 0);
  const ticketMedioCents = ordens.length > 0 ? Math.round(totalCents / ordens.length) : 0;

  res.json({
    month: mes,
    year: ano,
    orders_count: ordens.length,
    total_revenue: paraReais(totalCents),
    average_ticket: paraReais(ticketMedioCents),
    orders: ordens.map((os) => ({
      id: os.id,
      order_number: os.order_number,
      client_name: os.client_name_snapshot,
      vehicle_plate: os.vehicle_plate_snapshot,
      vehicle_desc: os.vehicle_desc_snapshot,
      payment_method: os.payment_method,
      status: os.status,
      date: os.completion_date ?? os.entry_date ?? os.createdAt,
      total_amount: paraReais(os.total_amount_cents),
      responsibles: os.responsibles.map((r) => r.team_member.name),
    })),
  });
});

router.get('/financial', async (req, res) => {
  const companyId = empresaDaRequisicao(req);
  const agora = new Date();
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1, 0, 0, 0, 0);
  const fimMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1, 0, 0, 0, 0);

  const [todasFinalizadas, doMes, ultimas10] = await Promise.all([
    prisma.serviceOrder.aggregate({
      where: { company_id: companyId, status: { in: STATUS_FINALIZADOS } },
      _sum: { total_amount_cents: true },
      _count: true,
    }),
    prisma.serviceOrder.aggregate({
      where: {
        company_id: companyId,
        status: { in: STATUS_FINALIZADOS },
        OR: [
          { completion_date: { gte: inicioMes, lt: fimMes } },
          { completion_date: null, entry_date: { gte: inicioMes, lt: fimMes } },
          { completion_date: null, entry_date: null, createdAt: { gte: inicioMes, lt: fimMes } },
        ],
      },
      _sum: { total_amount_cents: true },
      _count: true,
    }),
    prisma.serviceOrder.findMany({
      where: { company_id: companyId, status: { in: STATUS_FINALIZADOS } },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        responsibles: { include: { team_member: true } },
      },
    }),
  ]);

  const acumuladoCents = todasFinalizadas._sum.total_amount_cents ?? 0;
  const mesCents = doMes._sum.total_amount_cents ?? 0;
  const qtdMes = doMes._count ?? 0;
  const qtdTotal = todasFinalizadas._count ?? 0;
  const ticketMedioCents = qtdTotal > 0 ? Math.round(acumuladoCents / qtdTotal) : 0;

  res.json({
    total_revenue_all_time: paraReais(acumuladoCents),
    total_revenue_month: paraReais(mesCents),
    completed_orders_month: qtdMes,
    average_ticket: paraReais(ticketMedioCents),
    recent_orders: ultimas10.map((os) => ({
      id: os.id,
      order_number: os.order_number,
      client_name: os.client_name_snapshot,
      vehicle_plate: os.vehicle_plate_snapshot,
      vehicle_desc: os.vehicle_desc_snapshot,
      payment_method: os.payment_method,
      status: os.status,
      date: os.completion_date ?? os.entry_date ?? os.createdAt,
      total_amount: paraReais(os.total_amount_cents),
      responsibles: os.responsibles.map((r) => r.team_member.name),
    })),
  });
});

export default router;
