import type { ImageSourcePropType } from 'react-native';

// Brand logos: each brand's website icon (assets/brands). Brands without one
// (INTERMARCHE, PLENERGY, unknown codes) fall back to a coloured initial badge.
const LOGOS: Record<string, ImageSourcePropType> = {
  GALP: require('../../assets/brands/galp.png'),
  BP: require('../../assets/brands/bp.png'),
  REPSOL: require('../../assets/brands/repsol.png'),
  CEPSA: require('../../assets/brands/cepsa.png'),
  PRIO: require('../../assets/brands/prio.png'),
  SHELL: require('../../assets/brands/shell.png'),
  ESSO: require('../../assets/brands/esso.png'),
  AUCHAN: require('../../assets/brands/auchan.png'),
  LECLERC: require('../../assets/brands/leclerc.png'),
  CONTINENTE: require('../../assets/brands/continente.png'),
  PINGO_DOCE: require('../../assets/brands/pingo_doce.png'),
  ALVES_BANDEIRA: require('../../assets/brands/alves_bandeira.png'),
  PETROPRIX: require('../../assets/brands/petroprix.png'),
  BXPRESS: require('../../assets/brands/bxpress.png'),
  AVIA: require('../../assets/brands/avia.png'),
  Q8: require('../../assets/brands/q8.png'),
};

export function brandLogo(code: string): ImageSourcePropType | undefined {
  return LOGOS[code];
}

// Brand colours: used for the fallback badge and the map marker dots.
const COLORS: Record<string, string> = {
  GALP: '#F26B21',
  BP: '#00914C',
  REPSOL: '#F25C05',
  CEPSA: '#D7192D',
  PRIO: '#0A8FD1',
  SHELL: '#E8B400',
  ESSO: '#1D4F91',
  INTERMARCHE: '#E2001A',
  AUCHAN: '#E3051B',
  LECLERC: '#0060A8',
  CONTINENTE: '#E30613',
  PINGO_DOCE: '#5AA02C',
  ALVES_BANDEIRA: '#1B3F8B',
  PLENERGY: '#6A2C91',
  PETROPRIX: '#00A19A',
  BXPRESS: '#2B2B2B',
  AVIA: '#C8102E',
  Q8: '#0033A0',
};

export function brandColor(code: string): string {
  return COLORS[code] ?? '#6B7280';
}

export function brandInitials(label: string): string {
  const words = label.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
