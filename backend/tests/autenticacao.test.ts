
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import {
  criarOficina,
  derrubarServidor,
  prepararBanco,
  req,
  subirServidor,
} from './apoio';

beforeAll(async () => {
  await prepararBanco();
  await subirServidor();
});
afterAll(derrubarServidor);

describe('cadastro', () => {
  it('recusa senha com menos de 8 caracteres', async () => {
    const r = await req('POST', '/api/auth/register', {
      name: 'Curta',
      email: 'curta@teste.com',
      password: '123',
    });

    expect(r.status).toBe(400);
  });

  it('cria a conta, devolve token e nunca expõe a senha', async () => {
    const r = await req('POST', '/api/auth/register', {
      name: 'Dono',
      email: '  DONO@Teste.com ',
      password: 'senhaforte123',
    });

    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect(r.body.user).not.toHaveProperty('password');
    expect(r.body.user.email).toBe('dono@teste.com');
    expect(r.body.user.role).toBe('owner');
  });

  it('grava a senha como hash argon2id, nunca em texto puro', async () => {
    const { prisma } = await import('../src/prisma');
    const usuario = await prisma.user.findUnique({
      where: { email: 'dono@teste.com' },
      select: { password: true },
    });

    expect(usuario?.password).toMatch(/^\$argon2id\$/);
    expect(usuario?.password).not.toContain('senhaforte123');
  });

  it('ignora "role: admin" enviado no corpo — ninguém se promove', async () => {
    const r = await req('POST', '/api/auth/register', {
      name: 'Esperto',
      email: 'esperto@teste.com',
      password: 'senhaforte123',
      role: 'admin',
    });

    expect(r.body.user.role).toBe('owner');
  });

  it('não revela, no cadastro, que o e-mail já tem conta', async () => {
    const existente = await req('POST', '/api/auth/register', {
      name: 'Outro',
      email: 'dono@teste.com',
      password: 'senhaforte123',
    });

    expect(existente.status).toBe(202);
    expect(existente.body).not.toHaveProperty('token');
    expect(JSON.stringify(existente.body)).not.toMatch(/já existe/i);
  });
});

describe('login', () => {
  it('recusa senha errada', async () => {
    const r = await req('POST', '/api/auth/login', {
      email: 'dono@teste.com',
      password: 'senhaerrada',
    });

    expect(r.status).toBe(401);
  });

  it('responde igual para e-mail inexistente e senha errada', async () => {
    const errada = await req('POST', '/api/auth/login', {
      email: 'dono@teste.com',
      password: 'outraerrada',
    });

    const inexistente = await req('POST', '/api/auth/login', {
      email: 'ninguem@teste.com',
      password: 'qualquer',
    });

    expect(inexistente.status).toBe(errada.status);
    expect(inexistente.body.error).toBe(errada.body.error);
  });

  it('aceita a senha correta e devolve token', async () => {
    const r = await req('POST', '/api/auth/login', {
      email: 'dono@teste.com',
      password: 'senhaforte123',
    });

    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
  });

  it('bloqueia a conta após cinco tentativas erradas, sem revelar que bloqueou', async () => {
    const { prisma } = await import('../src/prisma');

    await req('POST', '/api/auth/register', {
      name: 'Alvo',
      email: 'alvo@teste.com',
      password: 'senhaforte123',
    });

    for (let i = 0; i < 5; i++) {
      await req('POST', '/api/auth/login', {
        email: 'alvo@teste.com',
        password: 'errada',
      });
    }

    const bloqueado = await req('POST', '/api/auth/login', {
      email: 'alvo@teste.com',
      password: 'senhaforte123',
    });

    const inexistente = await req('POST', '/api/auth/login', {
      email: 'ninguem-mesmo@teste.com',
      password: 'qualquer',
    });

    expect(bloqueado.status).toBe(inexistente.status);
    expect(bloqueado.body.error).toBe(inexistente.body.error);

    const registro = await prisma.user.findUnique({
      where: { email: 'alvo@teste.com' },
    });

    expect(registro?.locked_until).not.toBeNull();
  });

  it('libera a conta quando o bloqueio expira, sem contador acumulado', async () => {
    const { prisma } = await import('../src/prisma');

    await req('POST', '/api/auth/register', {
      name: 'Preso',
      email: 'preso@teste.com',
      password: 'senhaforte123',
    });

    for (let i = 0; i < 5; i++) {
      await req('POST', '/api/auth/login', {
        email: 'preso@teste.com',
        password: 'errada',
      });
    }

    await prisma.user.update({
      where: { email: 'preso@teste.com' },
      data: { locked_until: new Date(Date.now() - 60_000) },
    });

    await req('POST', '/api/auth/login', {
      email: 'preso@teste.com',
      password: 'errada',
    });

    const r = await req('POST', '/api/auth/login', {
      email: 'preso@teste.com',
      password: 'senhaforte123',
    });

    expect(r.status).toBe(200);
  });
});

describe('proteção das rotas', () => {
  it('recusa requisição sem token', async () => {
    const r = await req('GET', '/api/clients');
    expect(r.status).toBe(401);
  });

  it('recusa token forjado', async () => {
    const r = await req('GET', '/api/clients', undefined, 'nao.e.um.token');
    expect(r.status).toBe(401);
  });

  it('recusa token válido sem oficina, sem vazar dados', async () => {
    const cadastro = await req('POST', '/api/auth/register', {
      name: 'Sem oficina',
      email: 'semoficina@teste.com',
      password: 'senhaforte123',
    });

    const r = await req('GET', '/api/clients', undefined, cadastro.body.token);

    expect(r.status).toBe(403);
    expect(Array.isArray(r.body)).toBe(false);
  });
});

describe('cadastro da oficina', () => {
  it('nega a criação de empresa por conta operacional, mesmo com role forjado no corpo', async () => {
    const cadastro = await req('POST', '/api/auth/register', {
      name: 'Novo',
      email: 'novo@teste.com',
      password: 'senhaforte123',
    });

    const r = await req(
      'POST',
      '/api/auth/setup-company',
      { name: 'Oficina Nova', role: 'admin' },
      cadastro.body.token,
    );

    expect(r.status).toBe(404);
    expect(r.body).not.toHaveProperty('user');
  });

  it('permite criação somente à identidade administrativa canônica carregada do banco', async () => {
    const { prisma } = await import('../src/prisma');
    const cadastro = await req('POST', '/api/auth/register', {
      name: 'Admin Institucional',
      email: 'admin-setup-temporary@teste.com',
      password: 'senhaforte123',
    });
    await prisma.user.update({
      where: { email: 'admin-setup-temporary@teste.com' },
      data: { role: 'admin', email: 'dilneysantos.developer@gmail.com' },
    });
    const login = await req('POST', '/api/auth/login', {
      email: 'dilneysantos.developer@gmail.com', password: 'senhaforte123',
    });

    const r = await req(
      'POST',
      '/api/auth/setup-company',
      { name: 'Oficina Institucional' },
      login.body.token ?? cadastro.body.token,
    );

    expect(r.body.user.company_id).toBeTruthy();
    expect(r.body.user.role).toBe('admin');
    await prisma.user.update({
      where: { email: 'dilneysantos.developer@gmail.com' },
      data: { email: 'admin-setup-complete@teste.com', role: 'owner' },
    });
  });

  it('recusa segunda oficina para a mesma conta', async () => {
    const oficina = await criarOficina('Oficina Única', 'unica@teste.com');

    const r = await req(
      'POST',
      '/api/auth/setup-company',
      { name: 'Segunda' },
      oficina.token,
    );

    expect(r.status).toBe(404);
  });

  it('não deixa conta não autorizada criar empresa órfã', async () => {
    const { prisma } = await import('../src/prisma');
    const antes = await prisma.company.count();

    const cadastro = await req('POST', '/api/auth/register', {
      name: 'Fantasma',
      email: 'fantasma@teste.com',
      password: 'senhaforte123',
    });

    await prisma.user.delete({
      where: { email: 'fantasma@teste.com' },
    });

    const r = await req(
      'POST',
      '/api/auth/setup-company',
      { name: 'Oficina Fantasma' },
      cadastro.body.token,
    );

    expect(r.status).toBe(401);
    expect(await prisma.company.count()).toBe(antes);
  });
});

describe('troca de senha', () => {
  it('exige a senha atual correta', async () => {
    const oficina = await criarOficina('Oficina Senha', 'senha@teste.com');

    const r = await req(
      'POST',
      '/api/auth/change-password',
      { current_password: 'errada', new_password: 'novasenha123' },
      oficina.token,
    );

    expect(r.status).toBe(401);
  });

  it('troca a senha e a nova passa a valer', async () => {
    const oficina = await criarOficina('Oficina Troca', 'troca@teste.com');

    const troca = await req(
      'POST',
      '/api/auth/change-password',
      { current_password: 'senhaforte123', new_password: 'senhanova456' },
      oficina.token,
    );

    expect(troca.status).toBe(200);

    const antiga = await req('POST', '/api/auth/login', {
      email: 'troca@teste.com',
      password: 'senhaforte123',
    });

    expect(antiga.status).toBe(401);

    const nova = await req('POST', '/api/auth/login', {
      email: 'troca@teste.com',
      password: 'senhanova456',
    });

    expect(nova.status).toBe(200);
  });
});

describe('revogação de sessão', () => {
  it('invalida os tokens antigos ao trocar a senha', async () => {
    const oficina = await criarOficina('Oficina Revoga', 'revoga@teste.com');

    expect(
      (await req('GET', '/api/clients', undefined, oficina.token)).status,
    ).toBe(200);

    await new Promise((r) => setTimeout(r, 1100));

    const troca = await req(
      'POST',
      '/api/auth/change-password',
      { current_password: 'senhaforte123', new_password: 'senhanova456' },
      oficina.token,
    );

    expect(troca.status).toBe(200);

    const depois = await req('GET', '/api/clients', undefined, oficina.token);

    expect(depois.status).toBe(401);
  });

  it('invalida o token de impersonação ao voltar ao painel', async () => {
    const { prisma } = await import('../src/prisma');

    const admin = await criarOficina(
      'Oficina Admin',
      'admin-revoga@teste.com',
    );

    const alvo = await criarOficina(
      'Oficina Alvo',
      'alvo-revoga@teste.com',
    );

    await prisma.user.update({
      where: { id: admin.userId },
      data: {
        role: 'admin',
        email: 'dilneysantos.developer@gmail.com',
      },
    });

    try {
      const login = await req('POST', '/api/auth/login', {
        email: 'dilneysantos.developer@gmail.com',
        password: 'senhaforte123',
      });

      expect(login.status).toBe(200);

      const entrando = await req(
        'POST',
        '/api/auth/impersonate',
        { company_id: alvo.companyId },
        login.body.token,
      );

      expect(entrando.status).toBe(200);
      expect(entrando.body.token).toBeTruthy();

      const tokenImpersonado = entrando.body.token;

      const acessoEmpresa = await req(
        'GET',
        '/api/clients',
        undefined,
        tokenImpersonado,
      );

      expect(acessoEmpresa.status).toBe(200);

      const saindo = await req(
        'POST',
        '/api/auth/impersonate',
        { company_id: null },
        tokenImpersonado,
      );

      expect(saindo.status).toBe(200);

      const depois = await req(
        'GET',
        '/api/clients',
        undefined,
        tokenImpersonado,
      );

      expect(depois.status).toBe(401);
    } finally {
      await prisma.user.update({
        where: { id: admin.userId },
        data: {
          email: 'admin-revoga@teste.com',
        },
      });
    }
  });

  it('invalida o token de um usuário que deixou de existir', async () => {
    const { prisma } = await import('../src/prisma');
    const oficina = await criarOficina('Oficina Sumida', 'sumida@teste.com');

    await prisma.user.delete({
      where: { id: oficina.userId },
    });

    const depois = await req(
      'GET',
      '/api/clients',
      undefined,
      oficina.token,
    );

    expect(depois.status).toBe(401);
  });
});

describe('identidade administrativa canônica', () => {
  it('bloqueia impersonação para usuário não canônico mesmo com role admin no banco', async () => {
    const { prisma } = await import('../src/prisma');

    const cadastro = await req('POST', '/api/auth/register', {
      name: 'Admin não canônico',
      email: 'admin-nao-canonico@teste.com',
      password: 'senhaforte123',
    });

    await prisma.user.update({
      where: { email: 'admin-nao-canonico@teste.com' },
      data: { role: 'admin' },
    });

    const login = await req('POST', '/api/auth/login', {
      email: 'admin-nao-canonico@teste.com',
      password: 'senhaforte123',
    });

    expect(login.status).toBe(200);

    const target = await criarOficina(
      'Empresa alvo',
      'empresa-alvo@teste.com',
    );

    const response = await req(
      'POST',
      '/api/auth/impersonate',
      { company_id: target.companyId },
      login.body.token,
    );

    expect(response.status).toBe(404);
    expect(cadastro.body.user.role).toBe('owner');
  });

  it('permite impersonação somente para a identidade canônica ativa com role admin', async () => {
    const { prisma } = await import('../src/prisma');

    await req('POST', '/api/auth/register', {
      name: 'Administrador canônico',
      email: 'dilneysantos.developer@gmail.com',
      password: 'senhaforte123',
    });

    await prisma.user.update({
      where: { email: 'dilneysantos.developer@gmail.com' },
      data: { role: 'admin' },
    });

    const login = await req('POST', '/api/auth/login', {
      email: 'dilneysantos.developer@gmail.com',
      password: 'senhaforte123',
    });

    const target = await criarOficina(
      'Empresa canônica alvo',
      'empresa-canonica-alvo@teste.com',
    );

    const response = await req(
      'POST',
      '/api/auth/impersonate',
      { company_id: target.companyId },
      login.body.token,
    );

    expect(response.status).toBe(200);
    expect(response.body.user.company_id).toBe(target.companyId);
  });
});
