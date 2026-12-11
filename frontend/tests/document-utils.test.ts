import { describe, expect, it } from 'vitest';
import { formatarData, formatarMoeda, whatsappUrl } from '../src/lib/format';
import { lerItens } from '../src/lib/documents';

describe('formatação de valores e datas', () => {
  it.each([
    [0, 'R$ 0,00'],
    [210.39, 'R$ 210,39'],
    [1234.5, 'R$ 1.234,50'],
  ])('formata %s como %s', (value, expected) => {
    expect(formatarMoeda(value).replace(/\u00a0/g, ' ')).toBe(expected);
  });

  it('trata valores ausentes como zero e datas inválidas como ausentes', () => {
    expect(formatarMoeda(null)).toContain('0,00');
    expect(formatarMoeda(undefined)).toContain('0,00');
    expect(formatarData(null)).toBe('—');
    expect(formatarData('')).toBe('—');
    expect(formatarData('nao-e-data')).toBe('—');
  });

  it('formata datas no padrão brasileiro', () => {
    expect(formatarData('2026-03-15T12:00:00.000Z')).toBe('15/03/2026');
  });
});

describe('leitura de itens de documento', () => {
  it('aceita arrays e JSON serializado', () => {
    expect(lerItens([{ type: 'part' }])).toHaveLength(1);
    expect(lerItens('[{"type":"part"}]')).toHaveLength(1);
  });

  it('retorna lista vazia quando o conteúdo não representa uma lista', () => {
    expect(lerItens('{{{')).toEqual([]);
    expect(lerItens(null)).toEqual([]);
    expect(lerItens('')).toEqual([]);
    expect(lerItens('{"item":1}')).toEqual([]);
  });
});

describe('link de WhatsApp', () => {
  it('normaliza o telefone e codifica a mensagem', () => {
    expect(whatsappUrl('(48) 99999-1234', 'Olá Bruno!')).toBe(
      'https://wa.me/5548999991234?text=Ol%C3%A1%20Bruno!',
    );
  });

  it('permite abrir o WhatsApp sem telefone cadastrado', () => {
    expect(whatsappUrl(null, 'Olá')).toBe('https://wa.me/?text=Ol%C3%A1');
  });
});
