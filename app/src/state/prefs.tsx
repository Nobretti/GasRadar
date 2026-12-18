import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ConnectorCode, FuelCode } from '@gasradar/shared';
import { DEFAULT_CAR, type CarProfile } from '@gasradar/shared/chargeTime';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Mode = 'fuel' | 'ev';

export interface EvPrefs {
  connectors: ConnectorCode[]; // empty = any
  minKw: number; // 0 = any
  car: CarProfile;
}

export interface Prefs {
  mode: Mode;
  fuels: FuelCode[]; // at least one
  brands: string[]; // empty = all brands
  radiusKm: number;
  /** Brand logos on station badges; off shows coloured initials (e.g. for store screenshots). */
  showLogos: boolean;
  ev: EvPrefs;
}

const DEFAULTS: Prefs = {
  mode: 'fuel',
  fuels: ['gasolina_95'],
  brands: [],
  radiusKm: 5,
  showLogos: false,
  ev: { connectors: [], minKw: 0, car: DEFAULT_CAR },
};

/** Read stored prefs, migrating the old single `fuel` field and filling in fields added later. */
function parseStored(s: string): Prefs {
  const raw = JSON.parse(s) as Partial<Prefs> & { fuel?: FuelCode };
  const fuels = raw.fuels?.length ? raw.fuels : raw.fuel ? [raw.fuel] : DEFAULTS.fuels;
  const ev = (raw.ev ?? {}) as Partial<EvPrefs>;
  return {
    mode: raw.mode === 'ev' ? 'ev' : 'fuel',
    fuels,
    brands: Array.isArray(raw.brands) ? raw.brands : DEFAULTS.brands,
    radiusKm: typeof raw.radiusKm === 'number' ? raw.radiusKm : DEFAULTS.radiusKm,
    showLogos: typeof raw.showLogos === 'boolean' ? raw.showLogos : DEFAULTS.showLogos,
    ev: {
      connectors: Array.isArray(ev.connectors) ? ev.connectors : DEFAULTS.ev.connectors,
      minKw: typeof ev.minKw === 'number' ? ev.minKw : DEFAULTS.ev.minKw,
      car: { ...DEFAULT_CAR, ...(ev.car ?? {}) },
    },
  };
}
const KEY = 'gasradar.prefs.v1';

interface PrefsCtx extends Prefs {
  ready: boolean;
  update: (p: Partial<Prefs>) => void;
  updateEv: (p: Partial<EvPrefs>) => void;
}

const Ctx = createContext<PrefsCtx | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((s) => s && setPrefs(parseStored(s)))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const value = useMemo<PrefsCtx>(() => {
    const save = (f: (prev: Prefs) => Prefs) =>
      setPrefs((prev) => {
        const next = f(prev);
        AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    return {
      ...prefs,
      ready,
      update: (p) => save((prev) => ({ ...prev, ...p })),
      updateEv: (p) => save((prev) => ({ ...prev, ev: { ...prev.ev, ...p } })),
    };
  }, [prefs, ready]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePrefs outside PrefsProvider');
  return c;
}
