import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('identidade institucional do favicon', () => {
  it('referencia o favicon institucional do GestorPro', () => {
    const index = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const favicon = readFileSync(resolve(process.cwd(), 'public/favicon.svg'), 'utf8');
    expect(index).toContain('href="/favicon.svg"');
    expect(index).not.toContain('/images/favicon.png');
    expect(favicon).toContain('<title id="title">Gestor Pro</title>');
    expect(favicon).toContain('#064e3b');
    expect(favicon).toContain('#a7f3d0');
    expect(favicon).not.toContain('#863bff');
  });
});
