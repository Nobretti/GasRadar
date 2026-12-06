// Canonical brand list used for filters. Anything not matched becomes OUTRAS ("Others"),
// while the raw brand is kept for display.

export interface CanonicalBrand {
  code: string;
  label: string;
  aliases: string[]; // normalized tokens (uppercase, no accents/punctuation)
}

export const BRANDS: CanonicalBrand[] = [
  { code: 'GALP', label: 'Galp', aliases: ['GALP'] },
  { code: 'BP', label: 'BP', aliases: ['BP'] },
  { code: 'REPSOL', label: 'Repsol', aliases: ['REPSOL'] },
  { code: 'CEPSA', label: 'Cepsa / Moeve', aliases: ['CEPSA', 'MOEVE'] },
  { code: 'PRIO', label: 'Prio', aliases: ['PRIO'] },
  { code: 'SHELL', label: 'Shell', aliases: ['SHELL'] },
  { code: 'ESSO', label: 'Esso', aliases: ['ESSO'] },
  { code: 'INTERMARCHE', label: 'Intermarché', aliases: ['INTERMARCHE', 'ECOMARCHE'] },
  { code: 'AUCHAN', label: 'Auchan', aliases: ['AUCHAN', 'JUMBO'] },
  { code: 'LECLERC', label: 'E.Leclerc', aliases: ['LECLERC'] },
  { code: 'CONTINENTE', label: 'Continente', aliases: ['CONTINENTE'] },
  { code: 'PINGO_DOCE', label: 'Pingo Doce', aliases: ['PINGO DOCE'] },
  { code: 'ALVES_BANDEIRA', label: 'Alves Bandeira', aliases: ['ALVES BANDEIRA'] },
  { code: 'PLENERGY', label: 'Plenergy', aliases: ['PLENERGY'] },
  { code: 'PETROPRIX', label: 'Petroprix', aliases: ['PETROPRIX'] },
  { code: 'BXPRESS', label: 'BXpress', aliases: ['BXPRESS'] },
  { code: 'AVIA', label: 'Avia', aliases: ['AVIA'] },
  { code: 'Q8', label: 'Q8', aliases: ['Q8'] },
];

export const OTHER_BRAND = { code: 'OUTRAS', label: 'Outras' };

export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

/** Map any raw brand / name string(s) to a canonical brand code. First non-OUTRAS hit wins. */
export function canonicalBrand(...candidates: (string | null | undefined)[]): string {
  for (const c of candidates) {
    if (!c) continue;
    const padded = ` ${normalizeText(c)} `;
    for (const b of BRANDS) {
      if (b.aliases.some((a) => padded.includes(` ${a} `))) return b.code;
    }
  }
  return OTHER_BRAND.code;
}

export function brandLabel(code: string): string {
  return BRANDS.find((b) => b.code === code)?.label ?? OTHER_BRAND.label;
}
