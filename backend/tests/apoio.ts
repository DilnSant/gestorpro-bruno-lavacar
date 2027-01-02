import { execSync } from 'node:child_process';
import path from 'node:path';
import 'dotenv/config';

// Os testes exigem um PostgreSQL local exclusivo.
// Nunca utilizar DATABASE_URL ou DIRECT_URL como fallback.
const URL_BANCO = process.env.TEST_DATABASE_URL;
const URL_DIRETA = process.env.TEST_DIRECT_URL;
const PORTA_BANCO_TESTE = process.env.TEST_DATABASE_PORT ?? '55432';

if (!URL_BANCO || !URL_DIRETA) {
  throw new Error(
    'Testes bloqueados: TEST_DATABASE_URL e TEST_DIRECT_URL são obrigatórias.',
  );
}

function validarBancoDeTeste(valor: string, variavel: string): URL {
  let url: URL;

  try {
    url = new URL(valor);
  } catch {
    throw new Error(`${variavel} não contém uma URL válida.`);
  }

  if (
    url.protocol !== 'postgresql:' ||
    url.hostname !== '127.0.0.1' ||
    url.port !== PORTA_BANCO_TESTE ||
    url.username !== 'gestorpro_test' ||
    url.pathname !== '/gestorpro_test'
  ) {
    throw new Error(
      `${variavel} bloqueada: use exclusivamente o PostgreSQL local gestorpro_test em 127.0.0.1:${PORTA_BANCO_TESTE}.`,
    );
  }

  return url;
}

const urlTeste = validarBancoDeTeste(URL_BANCO, 'TEST_DATABASE_URL');
const urlDireta = validarBancoDeTeste(URL_DIRETA, 'TEST_DIRECT_URL');

if (urlTeste.href !== urlDireta.href) {
  throw new Error(
    'Testes bloqueados: TEST_DATABASE_URL e TEST_DIRECT_URL devem apontar para a mesma conexão.',
  );
}

const SCHEMA_TESTE = 'teste';

const comSchema = (url: string, schema: string) => {
  const u = new URL(url);
  u.searchParams.set('schema', schema);
  return u.toString();
};

process.env.DATABASE_URL = comSchema(URL_BANCO, SCHEMA_TESTE);
process.env.DIRECT_URL = comSchema(URL_DIRETA, SCHEMA_TESTE);
process.env.JWT_SECRET = 'segredo-de-teste-suficientemente-longo';
process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_DISABLED = '1';

export const BASE = 'http://127.0.0.1:3998';

let servidor: { close: () => void } | null = null;

export async function prepararBanco() {
  // Derruba e recria o schema de teste: cada execução começa do zero, sem herdar
  // nada da anterior.
  execSync(
    `npx prisma db execute --url "${process.env.DIRECT_URL}" ` +
      `--stdin <<< 'DROP SCHEMA IF EXISTS ${SCHEMA_TESTE} CASCADE; CREATE SCHEMA ${SCHEMA_TESTE};'`,
    { cwd: path.resolve(__dirname, '..'), stdio: 'pipe', shell: '/bin/bash' },
  );

  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '..'),
    env: process.env,
    stdio: 'pipe',
  });
}

export async function subirServidor() {
  const { criarApp } = await import('../src/app');
  const app = criarApp();
  await new Promise<void>((resolve) => {
    servidor = app.listen(3998, '127.0.0.1', () => resolve()) as unknown as { close: () => void };
  });
}

export async function derrubarServidor() {
  const { prisma } = await import('../src/prisma');
  await prisma.$disconnect();
  servidor?.close();
}

type Resposta<T> = { status: number; body: T };

export async function req<T = any>(
  metodo: string,
  caminho: string,
  corpo?: unknown,
  token?: string,
): Promise<Resposta<T>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const resposta = await fetch(BASE + caminho, {
    method: metodo,
    headers,
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });

  const texto = await resposta.text();
  return { status: resposta.status, body: texto ? JSON.parse(texto) : null };
}

/**
 * Envia arquivo. O `req()` acima força JSON, então não serve para multipart.
 */
export async function enviarArquivo(
  token: string,
  nome: string,
  conteudo: Buffer | string,
  mime = 'application/octet-stream',
) {
  const form = new FormData();
  const bytes = typeof conteudo === 'string' ? Buffer.from(conteudo) : conteudo;
  form.append('files', new Blob([new Uint8Array(bytes)], { type: mime }), nome);

  const resposta = await fetch(`${BASE}/api/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  const texto = await resposta.text();
  return { status: resposta.status, body: texto ? JSON.parse(texto) : null };
}

/** Baixa arquivo. Devolve headers e bytes, que o `req()` também não faz. */
export async function baixar(caminho: string, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const resposta = await fetch(BASE + caminho, { headers });
  const buffer = Buffer.from(await resposta.arrayBuffer());

  return {
    status: resposta.status,
    headers: resposta.headers,
    buffer,
    texto: buffer.toString('utf8'),
  };
}

/** PNG mínimo válido (assinatura + IHDR), para exercitar a detecção por conteúdo. */
export const PNG_VALIDO = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000100' +
    '05fe02fa0000000049454e44ae426082',
  'hex',
);

/** Conta de tenant semeada diretamente no banco de teste. Devolve token e ids úteis. */
export async function criarOficina(nome: string, email: string) {
  const cadastro = await req('POST', '/api/auth/register', {
    name: `Dono ${nome}`,
    email,
    password: 'senhaforte123',
  });

  // Falhar aqui com a resposta do servidor evita que o teste real quebre depois
  // com um "cannot read property of undefined" que não diz nada.
  if (!cadastro.body?.token) {
    throw new Error(
      `Não foi possível cadastrar "${email}" (HTTP ${cadastro.status}): ${JSON.stringify(cadastro.body)}`,
    );
  }

  // Este helper prepara fixtures de tenant; criação pela API é coberta
  // separadamente e exige a identidade institucional canônica.
  const { prisma } = await import('../src/prisma');
  const usuario = await prisma.user.findUniqueOrThrow({ where: { email } });
  const empresa = await prisma.company.create({ data: { name: nome } });
  await prisma.user.update({ where: { id: usuario.id }, data: { company_id: empresa.id } });
  const login = await req('POST', '/api/auth/login', { email, password: 'senhaforte123' });
  if (!login.body?.token) {
    throw new Error(`Não foi possível autenticar a fixture "${email}" (HTTP ${login.status}).`);
  }

  return {
    token: login.body.token as string,
    userId: usuario.id,
    companyId: empresa.id,
  };
}

export const ITENS_EXEMPLO = [
  { type: 'service', description: 'Troca de óleo', quantity: 1, unit_price: 120.5 },
  { type: 'part', description: 'Filtro de óleo', quantity: 3, unit_price: 33.33 },
];
