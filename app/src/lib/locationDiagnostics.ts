import Constants from 'expo-constants';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { currentFix, lastKnown, sourceName, type Fix } from './locationSource';

const MS = 12_000;

/** Run `fn`, give up after `ms`, and describe the outcome in one line. */
async function probe<T>(fn: () => Promise<T>, show: (v: T) => string, ms = MS): Promise<string> {
  const t0 = Date.now();
  try {
    const v = await Promise.race([
      fn(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`sem resposta em ${ms / 1000} s`)), ms)),
    ]);
    return `${show(v)} (${Date.now() - t0} ms)`;
  } catch (e) {
    return `ERRO: ${e instanceof Error ? e.message : String(e)}`;
  }
}

const pos = (p: Fix | null) =>
  p
    ? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)} ±${Math.round(p.accuracy ?? -1)} m, ` +
      `há ${Math.round((Date.now() - p.timestamp) / 1000)} s`
    : 'nenhuma';

/**
 * A plain-text report of everything that decides whether the app gets a position: permission,
 * location switch, providers, and a live attempt at each accuracy. Meant to be screenshotted.
 */
export async function locationReport(state: {
  status: string;
  watching: boolean;
  errors: string[];
}): Promise<string> {
  const lines: string[] = [];
  const add = (k: string, v: string) => lines.push(`${k}: ${v}`);

  add('App', `${Constants.expoConfig?.version ?? '?'} · ${Platform.OS} ${String(Platform.Version)}`);
  if (Platform.OS === 'android') {
    const c = Platform.constants as { Manufacturer?: string; Brand?: string; Model?: string };
    add('Telemóvel', [c.Manufacturer ?? c.Brand, c.Model].filter(Boolean).join(' ') || '?');
  }
  add('Estado na app', `${state.status}${state.watching ? ' · a seguir posição' : ' · sem seguimento'}`);

  add(
    'Permissão',
    await probe(Location.getForegroundPermissionsAsync, (p) => {
      const acc = (p as { android?: { accuracy?: string } }).android?.accuracy;
      return `${p.status}${acc ? ` · ${acc === 'fine' ? 'precisa' : 'aproximada'}` : ''}${p.canAskAgain ? '' : ' · não volta a perguntar'}`;
    }),
  );
  add('Localização ligada', await probe(Location.hasServicesEnabledAsync, (v) => (v ? 'sim' : 'NÃO')));
  add(
    'Fornecedores',
    await probe(Location.getProviderStatusAsync, (s) =>
      [
        `serviços ${s.locationServicesEnabled ? 'sim' : 'não'}`,
        s.gpsAvailable != null ? `GPS ${s.gpsAvailable ? 'sim' : 'não'}` : null,
        s.networkAvailable != null ? `rede ${s.networkAvailable ? 'sim' : 'não'}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    ),
  );
  add('Fonte', await probe(sourceName, (n) => n));
  add('Última posição', await probe(lastKnown, pos));
  add('Posição (GPS)', await probe(() => currentFix(20), pos, 25_000));
  lines.push('', 'Erros recentes:', ...(state.errors.length ? state.errors : ['nenhum']));
  return lines.join('\n');
}
