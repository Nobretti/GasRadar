import Slider from '@react-native-community/slider';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { api } from '../api/client';
import { BrandBadge } from '../components/BrandBadge';
import { FUELS_BY_GROUP, toggleFuel } from '../lib/fuels';
import { usePrefs } from '../state/prefs';
import { useTheme } from '../theme';

export default function FiltersScreen() {
  const t = useTheme();
  const prefs = usePrefs();
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: 60 * 60_000 });

  const toggleBrand = (code: string) =>
    prefs.update({
      brands: prefs.brands.includes(code) ? prefs.brands.filter((b) => b !== code) : [...prefs.brands, code],
    });

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image source={require('../../assets/logo.png')} style={styles.logo} accessibilityLabel="GasRadar" />
          <Text style={[styles.title, { color: t.text }]}>Filtros</Text>
        </View>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={[styles.done, { color: t.primary }]}>Concluído</Text>
        </Pressable>
      </View>

      <Text style={[styles.section, { color: t.muted }]}>MODO</Text>
      <View style={styles.wrap}>
        <Chip label="⛽ Combustível" active={prefs.mode === 'fuel'} onPress={() => prefs.update({ mode: 'fuel' })} />
        <Chip label="⚡ Elétrico" active={prefs.mode === 'ev'} onPress={() => prefs.update({ mode: 'ev' })} />
      </View>

      {prefs.mode === 'ev' ? (
        <CarSettings />
      ) : (
        <>
      <Text style={[styles.section, { color: t.muted }]}>COMBUSTÍVEIS · escolha um ou mais</Text>
      {FUELS_BY_GROUP.map((g) => (
        <View key={g.id} style={styles.group}>
          <Text style={[styles.groupLabel, { color: t.text }]}>{g.label}</Text>
          <View style={styles.wrap}>
            {g.fuels.map((f) => (
              <Chip
                key={f.code}
                label={f.label}
                active={prefs.fuels.includes(f.code)}
                onPress={() => prefs.update({ fuels: toggleFuel(prefs.fuels, f.code) })}
              />
            ))}
          </View>
        </View>
      ))}

      <View style={styles.sectionRow}>
        <Text style={[styles.section, { color: t.muted }]}>POSTOS</Text>
        {prefs.brands.length > 0 && (
          <Pressable onPress={() => prefs.update({ brands: [] })} hitSlop={8}>
            <Text style={{ color: t.primary, fontWeight: '600' }}>Todas</Text>
          </Pressable>
        )}
      </View>
      {meta.isPending ? (
        <ActivityIndicator color={t.muted} />
      ) : meta.isError ? (
        <Text style={{ color: t.muted }}>Não foi possível carregar os postos.</Text>
      ) : (
        <View style={styles.wrap}>
          <Chip label="Todas" active={prefs.brands.length === 0} onPress={() => prefs.update({ brands: [] })} />
          {meta.data.brands.map((b) => (
            <Chip
              key={b.code}
              label={b.label}
              active={prefs.brands.includes(b.code)}
              onPress={() => toggleBrand(b.code)}
              icon={<BrandBadge brand={b.code} label={b.label} size={20} />}
            />
          ))}
        </View>
      )}
        </>
      )}

      <Text style={[styles.section, { color: t.muted }]}>RAIO DE PESQUISA · {prefs.radiusKm} km</Text>
      <Slider
        minimumValue={1}
        maximumValue={25}
        step={1}
        value={prefs.radiusKm}
        onSlidingComplete={(v) => prefs.update({ radiusKm: Math.round(v) })}
        minimumTrackTintColor={t.primary}
        maximumTrackTintColor={t.border}
        thumbTintColor={t.primary}
      />
      <Text style={[styles.hint, { color: t.muted }]}>
        Se não houver postos neste raio, a pesquisa é alargada automaticamente.
      </Text>

      <Text style={[styles.section, { color: t.muted }]}>APRESENTAÇÃO</Text>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={[styles.groupLabel, { color: t.text }]}>Logótipos dos postos</Text>
          <Text style={[styles.hint, { color: t.muted }]}>Desligado: mostra as iniciais do posto.</Text>
        </View>
        <Switch
          value={prefs.showLogos}
          onValueChange={(v) => prefs.update({ showLogos: v })}
          trackColor={{ true: t.primary, false: t.border }}
          accessibilityLabel="Mostrar logótipos dos postos"
        />
      </View>

      <Text style={[styles.source, { color: t.muted }]}>
        Fonte dos preços: Direção-Geral de Energia e Geologia (DGEG) — Preços dos Combustíveis Online. Os
        preços são comunicados pelos postos e podem não corresponder ao preço na bomba; junto a cada preço
        aparece a data e hora da última atualização.
        {'\n'}Mapa de postos: © OpenStreetMap contributors.
        {meta.data?.last_ingest_at ? `\nÚltima consulta à DGEG: ${new Date(meta.data.last_ingest_at).toLocaleString('pt-PT')}.` : ''}
        {'\n'}Postos de carregamento: Open Charge Map (CC BY 4.0).
        {meta.data?.ev_last_ingest_at ? ` Atualizado ${new Date(meta.data.ev_last_ingest_at).toLocaleString('pt-PT')}.` : ''}
        {prefs.mode === 'ev' ? '\nTempos de carregamento são estimativas com base na potência do posto e no seu carro.' : ''}
        {'\n'}As marcas e logótipos pertencem aos respetivos proprietários; o GasRadar não é afiliado a nenhuma delas.
      </Text>
      <Pressable onPress={() => router.push('/privacidade')} hitSlop={8} accessibilityRole="link">
        <Text style={[styles.privacy, { color: t.primary }]}>Política de privacidade ›</Text>
      </Pressable>
    </ScrollView>
  );
}

const BATTERY_STEPS = [20, 120, 5] as const; // min, max, step (kWh)
const FROM_OPTIONS = [10, 20, 30, 40];
const TO_OPTIONS = [80, 90, 100];
const AC_OPTIONS = [3.7, 7.4, 11, 22];
const DC_OPTIONS = [50, 100, 150, 250];

const kw = (n: number) => `${String(n).replace('.', ',')} kW`;

/** Electric mode: the car profile used for charge-time estimates. */
function CarSettings() {
  const t = useTheme();
  const prefs = usePrefs();
  const car = prefs.ev.car;
  const setCar = (p: Partial<typeof car>) => prefs.updateEv({ car: { ...car, ...p } });
  return (
    <>
      <Text style={[styles.section, { color: t.muted }]}>O SEU CARRO · BATERIA {car.batteryKwh} kWh</Text>
      <Slider
        minimumValue={BATTERY_STEPS[0]}
        maximumValue={BATTERY_STEPS[1]}
        step={BATTERY_STEPS[2]}
        value={car.batteryKwh}
        onSlidingComplete={(v) => setCar({ batteryKwh: Math.round(v) })}
        minimumTrackTintColor={t.primary}
        maximumTrackTintColor={t.border}
        thumbTintColor={t.primary}
      />

      <Text style={[styles.section, { color: t.muted }]}>CARREGAR DE {car.fromPct}% ATÉ {car.toPct}%</Text>
      <View style={styles.wrap}>
        {FROM_OPTIONS.map((p) => (
          <Chip key={`f${p}`} label={`de ${p}%`} active={car.fromPct === p} onPress={() => setCar({ fromPct: p })} />
        ))}
      </View>
      <View style={styles.wrap}>
        {TO_OPTIONS.map((p) => (
          <Chip key={`t${p}`} label={`até ${p}%`} active={car.toPct === p} onPress={() => setCar({ toPct: p })} />
        ))}
      </View>

      <Text style={[styles.section, { color: t.muted }]}>CARREGAMENTO AC DO CARRO</Text>
      <View style={styles.wrap}>
        {AC_OPTIONS.map((v) => (
          <Chip key={v} label={kw(v)} active={car.maxAcKw === v} onPress={() => setCar({ maxAcKw: v })} />
        ))}
      </View>

      <Text style={[styles.section, { color: t.muted }]}>CARREGAMENTO DC MÁXIMO</Text>
      <View style={styles.wrap}>
        {DC_OPTIONS.map((v) => (
          <Chip key={v} label={kw(v)} active={car.maxDcKw === v} onPress={() => setCar({ maxDcKw: v })} />
        ))}
      </View>
      <Text style={[styles.hint, { color: t.muted }]}>
        As fichas e a potência mínima escolhem-se no ecrã principal.
      </Text>
    </>
  );
}

function Chip({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon?: React.ReactNode }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityState={{ selected: active }}
      style={[styles.chip, { backgroundColor: active ? t.chipActive : t.surface }]}
    >
      {icon}
      <Text style={[styles.chipText, { color: active ? t.chipActiveText : t.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // maxWidth keeps it readable on desktop.
  content: { padding: 20, paddingBottom: 48, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: '800' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 9 },
  done: { fontSize: 16, fontWeight: '700' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, marginTop: 12 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // maxWidth + flexShrink: a long label is cut with "…" instead of running past the screen edge.
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, maxWidth: '100%' },
  chipText: { fontWeight: '600', flexShrink: 1 },
  group: { gap: 6 },
  groupLabel: { fontSize: 14, fontWeight: '700' },
  hint: { fontSize: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchText: { flex: 1, gap: 2 },
  source: { fontSize: 11, marginTop: 24, lineHeight: 16 },
  privacy: { fontSize: 13, fontWeight: '700' },
});
