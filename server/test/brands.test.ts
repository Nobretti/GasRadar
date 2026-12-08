import { describe, expect, it } from 'vitest';
import { canonicalBrand, normalizeText } from '../src/ingest/brands.js';
import { dedupeStations, isValidPtCoord, parsePrice, type DgegStation } from '../src/ingest/dgeg.js';

describe('canonicalBrand', () => {
  it.each([
    ['GALP', 'GALP'],
    ['Galp Energia', 'GALP'],
    ['BP', 'BP'],
    ['BP Portugal', 'BP'],
    ['CEPSA', 'CEPSA'],
    ['MOEVE', 'CEPSA'],
    ['INTERMARCHÉ', 'INTERMARCHE'],
    ['E.Leclerc', 'LECLERC'],
    ['JUMBO', 'AUCHAN'],
    ['PETROPRIX ', 'PETROPRIX'],
    ['Pingo Doce', 'PINGO_DOCE'],
    ['Genérico', 'OUTRAS'],
    ['BXPRESS', 'BXPRESS'],
  ])('%s -> %s', (raw, code) => expect(canonicalBrand(raw)).toBe(code));

  it('does not match brand substrings inside other words', () => {
    expect(canonicalBrand('PRIORIDADE COMBUSTÍVEIS')).toBe('OUTRAS');
    expect(canonicalBrand('Ecobrent')).toBe('OUTRAS');
  });

  it('falls back to later candidates', () => {
    expect(canonicalBrand(null, 'Genérico', 'Posto Repsol Lumiar')).toBe('REPSOL');
  });

  it('normalizes accents and punctuation', () => {
    expect(normalizeText("Cidade N'Aldeia")).toBe('CIDADE N ALDEIA');
  });
});

describe('dgeg parsing', () => {
  it('parses Portuguese price strings', () => {
    expect(parsePrice('1,795 €')).toBe(1.795);
    expect(parsePrice('0,899 €')).toBe(0.899);
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('0,000 €')).toBeNull();
  });

  it('validates coordinates in Portugal', () => {
    expect(isValidPtCoord(38.72, -9.14)).toBe(true); // Lisboa
    expect(isValidPtCoord(32.65, -16.91)).toBe(true); // Funchal
    expect(isValidPtCoord(37.74, -25.67)).toBe(true); // Ponta Delgada
    expect(isValidPtCoord(40.42, -3.7)).toBe(false); // Madrid
    expect(isValidPtCoord(0, 0)).toBe(false);
    expect(isValidPtCoord(null, null)).toBe(false);
  });
});

describe('dedupeStations', () => {
  const row = (Id: number, DataAtualizacao: string, Preco: string) => ({ Id, DataAtualizacao, Preco }) as DgegStation;
  it('keeps one row per station, the most recent report', () => {
    const out = dedupeStations([row(1, '2026-12-01 10:00', '1,7'), row(2, '2026-12-01 09:00', '1,8'), row(1, '2026-12-07 08:00', '1,6')]);
    expect(out.map((r) => [r.Id, r.Preco])).toEqual([[1, '1,6'], [2, '1,8']]);
  });
});
