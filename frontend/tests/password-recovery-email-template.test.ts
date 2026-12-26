import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const templatePath = resolve(process.cwd(), '../supabase/templates/recovery.html');
const configPath = resolve(process.cwd(), '../supabase/config.jsonc');

describe('template de recuperação de senha', () => {
  it('está em pt-BR e mantém o ConfirmationURL seguro', () => {
    const template = readFileSync(templatePath, 'utf8');
    expect(template).toContain('<html lang="pt-BR">');
    expect(template).toContain('Redefinir sua senha');
    expect(template).toContain('Recebemos uma solicitação para redefinir a senha da sua conta no Gestor Pro.');
    expect(template).toContain('REDEFINIR MINHA SENHA');
    expect(template).toContain('Se você não solicitou a redefinição de senha, ignore este e-mail. Sua senha atual continuará válida.');
    expect(template).toContain('href="{{ .ConfirmationURL }}"');
    expect(template).not.toContain('Reset your password');
  });

  it('configura o template recovery local com assunto institucional', () => {
    const config = readFileSync(configPath, 'utf8');
    expect(config).toContain('"recovery"');
    expect(config).toContain('Redefinição de senha — Gestor Pro');
    expect(config).toContain('./supabase/templates/recovery.html');
  });
});
