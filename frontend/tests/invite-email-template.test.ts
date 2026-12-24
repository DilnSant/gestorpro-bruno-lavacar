import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('modelo do e-mail de convite', () => {
  it('define assunto e mensagem integralmente em português brasileiro com UTF-8', () => {
    const template = readFileSync(resolve(process.cwd(), '../supabase/templates/invite.html'), 'utf8');
    const config = readFileSync(resolve(process.cwd(), '../supabase/config.jsonc'), 'utf8');

    expect(config).toContain('Você foi convidado para acessar o Lavacar!');
    expect(template).toContain('<html lang="pt-BR">');
    expect(template).toContain('<meta charset="UTF-8">');
    expect(template).toContain('<title>Você foi convidado para acessar o Lavacar!</title>');
    expect(template).toContain('Você recebeu um convite!');
    expect(template).toContain('Você foi convidado para acessar o sistema Lavacar.');
    expect(template).toContain('Para ativar sua conta, clique no botão abaixo e siga as instruções para cadastrar sua senha pessoal.');
    expect(template).toContain('ACEITAR CONVITE');
    expect(template).toContain('Se você não reconhece este convite, ignore esta mensagem.');
    expect(template).toContain('Lavacar — Gestão Inteligente para Estética Automotiva.');
    expect(template).toContain('href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=invite"');
    expect(template).toContain('{{ .TokenHash }}');
  });
});
