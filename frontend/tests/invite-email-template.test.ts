import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('modelo do e-mail de convite', () => {
  it('define assunto e mensagem integralmente em português brasileiro com UTF-8', () => {
    const template = readFileSync(resolve(process.cwd(), '../supabase/templates/invite.html'), 'utf8');
    const config = readFileSync(resolve(process.cwd(), '../supabase/config.jsonc'), 'utf8');

    expect(config).toContain('Você foi convidado para participar da equipe Lavacar!');
    expect(template).toContain('<html lang="pt-BR">');
    expect(template).toContain('<meta charset="UTF-8">');
    expect(template).toContain('Você recebeu um convite para fazer parte da equipe Lavacar.');
    expect(template).toContain('Aceitar convite e criar senha');
    expect(template).toContain('Se você não reconhece este convite, ignore esta mensagem.');
    expect(template).toContain('{{ .TokenHash }}');
  });
});
