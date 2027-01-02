import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('modelo do e-mail de convite', () => {
  it('define assunto e mensagem integralmente em português brasileiro com UTF-8', () => {
    const template = readFileSync(resolve(process.cwd(), '../supabase/templates/invite.html'), 'utf8');
    const config = readFileSync(resolve(process.cwd(), '../supabase/config.jsonc'), 'utf8');

    expect(config).toContain(
      '"subject": "Você foi convidado para acessar {{ .Data.company_name }}!"',
    );
    expect(template).toContain('<html lang="pt-BR">');
    expect(template).toContain('<meta charset="UTF-8">');
    expect(template).toContain('<title>Convite GestorPro — {{ .Data.company_name }}</title>');
    expect(template).toContain('Você foi convidado para acessar {{ .Data.company_name }}!');
    expect(template).toContain('Você foi convidado pelo GestorPro para administrar a empresa {{ .Data.company_name }}.');
    expect(template).toContain('Você foi convidado pela empresa {{ .Data.company_name }} para acessar o sistema de gestão.');
    expect(template).toContain('Para ativar sua conta, clique no botão abaixo e siga as instruções para cadastrar sua senha pessoal.');
    expect(template).toContain('ACEITAR CONVITE');
    expect(template).toContain('Se você não reconhece este convite, ignore esta mensagem.');
    expect(template).toContain('Gestor Pro — Gestão inteligente para sua empresa.');
    expect(template).toContain('{{ .Data.company_logo_url }}');
    expect(template).toContain('{{ if eq .Data.invite_kind "staff" }}');
    expect(template).toContain('href="{{ .ConfirmationURL }}"');
  });
});
