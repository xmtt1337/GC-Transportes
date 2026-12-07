/// <reference types="node" />
/**
 * Formatação pt-BR, leitura de números digitados e datas do diário.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fmtGrams, fmtKcal, fmtNumber, fmtPrecise, fmtQuantity, parseDecimal, toInputText } from '../src/lib/format.ts';
import {
  addDays,
  diffDays,
  formatLong,
  isISODate,
  monthGrid,
  normalizeTime,
  relativeDayLabel,
  todayISO,
} from '../src/lib/dates.ts';
import { matchScore, normalize, tokens } from '../src/lib/text.ts';

describe('formatação', () => {
  it('milhar com ponto e decimal com vírgula', () => {
    assert.equal(fmtKcal(3900), '3.900');
    assert.equal(fmtNumber(1234567.891, 2), '1.234.567,89');
    assert.equal(fmtGrams(8.75), '8,8');
    assert.equal(fmtGrams(98.35), '98,4');
    assert.equal(fmtGrams(520), '520');
    assert.equal(fmtPrecise(98.35000000000001), '98,35');
    assert.equal(fmtPrecise(0.7000000000000001), '0,7');
  });

  it('desconhecido aparece como travessão', () => {
    assert.equal(fmtKcal(null), '—');
    assert.equal(fmtGrams(undefined), '—');
  });

  it('negativo usa sinal de menos tipográfico e zero não tem sinal', () => {
    assert.equal(fmtNumber(-120), '−120');
    assert.equal(fmtNumber(-0.001, 1), '0');
  });

  it('quantidade com unidade', () => {
    assert.equal(fmtQuantity(350, 'g'), '350 g');
    assert.equal(fmtQuantity(1.5, 'un'), '1,5 un');
    assert.equal(fmtQuantity(2.5, 'ml'), '2,5 ml');
  });

  it('lê o que o usuário digita no teclado numérico', () => {
    assert.equal(parseDecimal('350'), 350);
    assert.equal(parseDecimal('12,5'), 12.5);
    assert.equal(parseDecimal('12.5'), 12.5);
    assert.equal(parseDecimal('1.234,5'), 1234.5);
    assert.equal(parseDecimal(' '), null);
    assert.equal(parseDecimal('abc'), null);
    assert.equal(parseDecimal('3,'), 3);
  });

  it('texto de campo sem milhar', () => {
    assert.equal(toInputText(1234.5), '1234,5');
    assert.equal(toInputText(null), '');
  });
});

describe('datas', () => {
  it('soma dias atravessando mês e ano', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(diffDays('2026-12-01', '2026-12-06'), 5);
  });

  it('rótulos relativos', () => {
    const now = new Date(2026, 11, 6, 9, 0);
    assert.equal(todayISO(now), '2026-12-06');
    assert.equal(relativeDayLabel('2026-12-06', now), 'Hoje');
    assert.equal(relativeDayLabel('2026-12-05', now), 'Ontem');
    assert.equal(relativeDayLabel('2026-12-07', now), 'Amanhã');
    assert.equal(relativeDayLabel('2026-12-02', now), 'Quarta-feira');
    assert.equal(formatLong('2026-12-06', now), 'domingo, 6 de dezembro');
    assert.equal(formatLong('2025-12-06', now), 'sábado, 6 de dezembro de 2025');
  });

  it('valida datas', () => {
    assert.equal(isISODate('2026-02-30'), false);
    assert.equal(isISODate('2026-02-28'), true);
    assert.equal(isISODate('28/02/2026'), false);
  });

  it('grade do mês começa no domingo', () => {
    const g = monthGrid(2026, 11); // dezembro/2026 começa numa terça
    assert.deepEqual(g[0].slice(0, 3), [null, null, '2026-12-01']);
    assert.equal(g.flat().filter(Boolean).length, 31);
    assert.ok(g.every((w) => w.length === 7));
  });

  it('normaliza horários digitados', () => {
    assert.equal(normalizeTime('6:30'), '06:30');
    assert.equal(normalizeTime('0630'), '06:30');
    assert.equal(normalizeTime('22'), '22:00');
    assert.equal(normalizeTime('24:00'), null);
    assert.equal(normalizeTime('7.5'), '07:05');
  });
});

describe('busca sem acento', () => {
  it('normaliza', () => {
    assert.equal(normalize('Pão de Forma, Ômega'), 'pao de forma omega');
    assert.deepEqual(tokens('  Feijão   carioca '), ['feijao', 'carioca']);
  });

  it('pontua prefixo acima de meio da palavra e exige todos os termos', () => {
    const q = tokens('arroz coz');
    assert.ok(matchScore(normalize('Arroz, tipo 1, cozido'), q) > matchScore(normalize('Baião de dois, arroz e feijão-de-corda cozido'), q));
    assert.equal(matchScore(normalize('Arroz, tipo 1, cru'), q), -1);
  });
});
