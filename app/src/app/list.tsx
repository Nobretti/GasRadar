import type { EvStationResult, StationResult } from '@gasradar/shared';
import { estimateChargeMinutes, formatChargeTime } from '@gasradar/shared/chargeTime';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandBadge } from '../components/BrandBadge';
import { EvBadge, LiveBadge } from '../components/EvStation';
import { CheapestIcon, GoIcon } from '../components/Icons';
import { DEFAULT_ORIGIN } from '../config';
import { connectorLabel, formatKw } from '../lib/ev';
import { formatAge, formatDistance, formatPrice, formatUpdated, isStale } from '../lib/format';
import { byFuelOrder, fuelShort } from '../lib/fuels';
import { openDirections } from '../lib/navigate';
import { setPendingFocus, useEvStations, useFuelStations } from '../lib/stationQueries';
import { usePrefs } from '../state/prefs';
import { useTheme } from '../theme';

/** Litres used for the "full tank" cost and saving lines. */
const TANK_L = 50;

type FuelSort = 'price' | 'distance';
type EvSort = 'distance' | 'time';

const money = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const perLitre = (n: number) => `${n.toFixed(3).replace('.', ',')} €`;

/** Full-screen, ordered list of the current results (opened from the map's "Ver lista" link). */
export default function ListScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const params = useLocalSearchParams<{ lat?: string; lng?: string; label?: string }>();
  const lat = Number(params.lat);
  const lng = Number(params.lng);
  // Same centre as the map → same query key → served from the cache.
  const center = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : DEFAULT_ORIGIN;
  const ev = prefs.mode === 'ev';

  const fuelQuery = useFuelStations(center, !ev);
  const evQuery = useEvStations(center, ev);
  const query = ev ? evQuery : fuelQuery;

  const showOnMap = (id: number) => {
    setPendingFocus(id);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const where = params.label ? `perto de ${params.label}` : 'perto de si';
  const data = ev ? evQuery.data : fuelQuery.data;

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: t.bg, borderBottomColor: t.border }]}>
        {/* Same width as the list below, so it lines up on desktop. */}
        <View style={styles.headerInner}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={[styles.back, { color: t.primary }]}>‹ Mapa</Text>
          </Pressable>
          <Text style={[styles.title, { color: t.text }]}>{ev ? 'Postos de carregamento' : 'Postos de combustível'}</Text>
          <Text style={[styles.subtitle, { color: t.muted }]} numberOfLines={1}>
            {ev ? '' : `${prefs.fuels.map(fuelShort).join(', ')} · `}
            {where}
            {data ? ` · até ${data.radius_km} km` : ''}
          </Text>
        </View>
      </View>

      {query.isPending ? (
        <Centered text="A carregar…" spinner />
      ) : query.isError ? (
        <Centered text="Não foi possível carregar a lista.">
          <Pressable onPress={() => query.refetch()} style={[styles.retry, { backgroundColor: t.chipActive }]}>
            <Text style={{ color: t.chipActiveText, fontWeight: '700' }}>Tentar novamente</Text>
          </Pressable>
        </Centered>
      ) : ev ? (
        <EvList stations={evQuery.data?.stations ?? []} onShow={showOnMap} bottom={insets.bottom} />
      ) : (
        <FuelList stations={fuelQuery.data?.stations ?? []} onShow={showOnMap} bottom={insets.bottom} />
      )}
    </View>
  );
}

// ---------- Fuel ----------

function FuelList({ stations, onShow, bottom }: { stations: StationResult[]; onShow: (id: number) => void; bottom: number }) {
  const t = useTheme();
  const [sort, setSort] = useState<FuelSort>('price');
  const priced = stations.filter((s) => s.price != null);
  const cheapest = priced.length ? Math.min(...priced.map((s) => s.price!)) : null;
  const average = priced.length ? priced.reduce((a, s) => a + s.price!, 0) / priced.length : null;

  const ordered = useMemo(
    () =>
      [...stations].sort((a, b) =>
        sort === 'distance'
          ? a.distance_m - b.distance_m
          : (a.price ?? Infinity) - (b.price ?? Infinity) || a.distance_m - b.distance_m,
      ),
    [stations, sort],
  );

  if (!stations.length) return <Centered text="Nenhum posto encontrado com estes filtros." />;

  return (
    <FlatList
      data={ordered}
      keyExtractor={(s) => String(s.id)}
      contentContainerStyle={[styles.listContent, { paddingBottom: bottom + 24 }]}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          {cheapest != null && average != null && (
            <View style={[styles.summary, { backgroundColor: t.bg }]}>
              <SummaryItem label="Mais barato" value={perLitre(cheapest)} accent />
              <SummaryItem label="Média da zona" value={perLitre(average)} />
              <SummaryItem label={`Poupança em ${TANK_L} L`} value={money((average - cheapest) * TANK_L)} accent />
            </View>
          )}
          <SortChips
            value={sort}
            options={[
              { value: 'price', label: 'Mais barato' },
              { value: 'distance', label: 'Mais perto' },
            ]}
            onChange={setSort}
          />
        </View>
      }
      renderItem={({ item, index }) => (
        <FuelCard station={item} rank={index + 1} cheapest={cheapest} average={average} onShow={() => onShow(item.id)} />
      )}
    />
  );
}

function FuelCard({
  station: s,
  rank,
  cheapest,
  average,
  onShow,
}: {
  station: StationResult;
  rank: number;
  cheapest: number | null;
  average: number | null;
  onShow: () => void;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const stale = isStale(s.reported_at);
  const isCheapest = s.price != null && s.price === cheapest;
  const diff = s.price != null && cheapest != null ? s.price - cheapest : null;
  const vsAverage = s.price != null && average != null ? (average - s.price) * TANK_L : null;

  return (
    <View style={[styles.card, { backgroundColor: t.bg }]}>
      <CardHeader
        open={open}
        onToggle={() => setOpen((o) => !o)}
        rank={rank}
        badge={<BrandBadge brand={s.brand} label={s.brand_label} size={40} />}
        name={s.name}
        // The update time stays visible next to the price (DGEG's reuse terms).
        sub={
          <>
            {formatDistance(s.distance_m)}
            {s.reported_at ? (
              <Text style={stale ? styles.staleText : undefined}>
                {' · '}
                {stale ? '⚠ ' : ''}
                {formatUpdated(s.reported_at)}
              </Text>
            ) : null}
          </>
        }
        value={formatPrice(s.price)}
        valueColor={stale ? t.muted : isCheapest ? t.primary : t.text}
        caption={s.fuel ? fuelShort(s.fuel) : undefined}
      />

      {open && (
        <View style={styles.details}>
          <Text style={[styles.sub, { color: t.muted }]}>
            {[s.brand_label, s.address, s.locality ?? s.municipality].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.tags}>
            {isCheapest ? (
              <Tag icon={<CheapestIcon size={15} color="#FFFFFF" />} text="Mais barato" color={t.primary} strong />
            ) : diff != null ? (
              <Tag text={`+${perLitre(diff)}/L que o mais barato`} />
            ) : null}
            {s.price != null && <Tag text={`Depósito ${TANK_L} L: ${money(s.price * TANK_L)}`} />}
            {vsAverage != null && vsAverage > 0.005 && <Tag text={`Poupa ${money(vsAverage)} vs média`} color={t.primary} />}
            {s.reported_at && (
              <Tag text={`DGEG · atualizado ${formatUpdated(s.reported_at)} (${formatAge(s.reported_at)})`} warn={stale} />
            )}
          </View>
          {s.prices.length > 1 && (
            <View style={styles.others}>
              {byFuelOrder(s.prices.slice(1)).map((p) => (
                <View key={p.fuel} style={[styles.otherPill, { backgroundColor: t.surface }]}>
                  <Text style={[styles.otherFuel, { color: t.muted }]}>{fuelShort(p.fuel)}</Text>
                  <Text style={[styles.otherPrice, { color: t.text }]}>{formatPrice(p.price)}</Text>
                </View>
              ))}
            </View>
          )}
          <Actions name={s.name} lat={s.lat} lng={s.lng} onShow={onShow} />
        </View>
      )}
    </View>
  );
}

// ---------- EV ----------

function EvList({ stations, onShow, bottom }: { stations: EvStationResult[]; onShow: (id: number) => void; bottom: number }) {
  const t = useTheme();
  const prefs = usePrefs();
  const [sort, setSort] = useState<EvSort>('distance');
  const withTime = useMemo(
    () => stations.map((s) => ({ s, est: estimateChargeMinutes(s.connectors, prefs.ev.car, prefs.ev.connectors) })),
    [stations, prefs.ev.car, prefs.ev.connectors],
  );
  const ordered = useMemo(
    () =>
      [...withTime].sort((a, b) =>
        sort === 'time'
          ? (a.est?.minutes ?? Infinity) - (b.est?.minutes ?? Infinity) || a.s.distance_m - b.s.distance_m
          : a.s.distance_m - b.s.distance_m,
      ),
    [withTime, sort],
  );

  if (!stations.length) return <Centered text="Nenhum posto de carregamento encontrado com estes filtros." />;

  const car = prefs.ev.car;
  return (
    <FlatList
      data={ordered}
      keyExtractor={(x) => String(x.s.id)}
      contentContainerStyle={[styles.listContent, { paddingBottom: bottom + 24 }]}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <SortChips
            value={sort}
            options={[
              { value: 'distance', label: 'Mais perto' },
              { value: 'time', label: 'Carrega mais rápido' },
            ]}
            onChange={setSort}
          />
          <Text style={[styles.note, { color: t.muted }]}>
            {`Estimativas para ${car.batteryKwh} kWh, ${car.fromPct}→${car.toPct}%. Ajuste o seu carro nos filtros.`}
          </Text>
        </View>
      }
      renderItem={({ item, index }) => (
        <EvCard station={item.s} est={item.est} rank={index + 1} onShow={() => onShow(item.s.id)} />
      )}
    />
  );
}

function EvCard({
  station: s,
  est,
  rank,
  onShow,
}: {
  station: EvStationResult;
  est: ReturnType<typeof estimateChargeMinutes>;
  rank: number;
  onShow: () => void;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: t.bg }]}>
      <CardHeader
        open={open}
        onToggle={() => setOpen((o) => !o)}
        rank={rank}
        badge={<EvBadge kw={s.max_power_kw} size={40} />}
        name={s.name}
        sub={[formatDistance(s.distance_m), s.max_power_kw != null ? `até ${formatKw(s.max_power_kw)}` : null]
          .filter(Boolean)
          .join(' · ')}
        value={est ? formatChargeTime(est.minutes) : '—'}
        valueColor={est ? t.text : t.muted}
        caption={est ? `a ~${formatKw(est.power_kw)}` : undefined}
      />

      {open && (
        <View style={styles.details}>
          <Text style={[styles.sub, { color: t.muted }]}>
            {[s.operator, s.address, s.locality].filter(Boolean).join(' · ') || '—'}
          </Text>
          <View style={styles.tags}>
            {s.live ? <LiveBadge live={s.live} compact /> : <Tag text="Estado em tempo real indisponível" />}
            {!!s.usage_cost && <Tag text={`Preço: ${s.usage_cost}`} />}
            {!est && <Tag text="Potência desconhecida" />}
          </View>
          {s.connectors.length > 0 && (
            <View style={styles.others}>
              {s.connectors.map((c, i) => (
                <View key={i} style={[styles.otherPill, { backgroundColor: t.surface }]}>
                  <Text style={[styles.otherFuel, { color: t.muted }]}>
                    {connectorLabel(c.connector)} · {c.current}
                  </Text>
                  <Text style={[styles.otherPrice, { color: t.text }]}>
                    {formatKw(c.power_kw)}
                    {c.quantity > 1 ? ` ×${c.quantity}` : ''}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <Actions name={s.name} lat={s.lat} lng={s.lng} onShow={onShow} />
        </View>
      )}
    </View>
  );
}

// ---------- Shared bits ----------

/** The always-visible line of a list card; tapping it shows or hides the details. */
function CardHeader({
  open,
  onToggle,
  rank,
  badge,
  name,
  sub,
  value,
  valueColor,
  caption,
}: {
  open: boolean;
  onToggle: () => void;
  rank: number;
  badge: ReactNode;
  name: string;
  sub: ReactNode;
  value: string;
  valueColor: string;
  caption?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityHint={open ? 'Esconder detalhes' : 'Mostrar detalhes'}
      style={({ pressed }) => [styles.cardTop, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Text style={[styles.rank, { color: t.muted }]}>{rank}</Text>
      {badge}
      <View style={styles.info}>
        <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <View style={styles.priceCol}>
        <Text style={[styles.price, { color: valueColor }]} numberOfLines={1}>
          {value}
        </Text>
        {caption && (
          <Text style={[styles.fuel, { color: t.muted }]} numberOfLines={1}>
            {caption}
          </Text>
        )}
      </View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
    </Pressable>
  );
}

function Actions({ name, lat, lng, onShow }: { name: string; lat: number; lng: number; onShow: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.actions}>
      <Pressable onPress={onShow} style={[styles.btn, { backgroundColor: t.surface }]} accessibilityRole="button">
        <Text style={[styles.btnText, { color: t.text }]}>Ver no mapa</Text>
      </Pressable>
      <Pressable
        onPress={() => openDirections(lat, lng, name)}
        style={[styles.btn, styles.go, { backgroundColor: t.primary }]}
        accessibilityRole="button"
        accessibilityLabel={`Ir para ${name}`}
      >
        <GoIcon size={20} color={t.primaryText} />
      </Pressable>
    </View>
  );
}

function Tag({
  text,
  icon,
  color,
  strong,
  warn,
}: {
  text?: string;
  icon?: ReactNode;
  color?: string;
  strong?: boolean;
  warn?: boolean;
}) {
  const t = useTheme();
  const bg = warn ? '#FEF3C7' : strong && color ? color : t.surface;
  const fg = warn ? '#92400E' : strong ? '#FFFFFF' : (color ?? t.muted);
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      {icon}
      {text != null && (
        <Text style={[styles.tagText, { color: fg }]} numberOfLines={2}>
          {text}
        </Text>
      )}
    </View>
  );
}

function SummaryItem({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.summaryItem}>
      <Text style={[styles.summaryValue, { color: accent ? t.primary : t.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={[styles.summaryLabel, { color: t.muted }]}>{label}</Text>
    </View>
  );
}

function SortChips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={styles.sortRow}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            style={[styles.sortChip, { backgroundColor: active ? t.chipActive : t.bg }]}
          >
            <Text style={{ color: active ? t.chipActiveText : t.text, fontWeight: '700', fontSize: 13 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Centered({ text, spinner, children }: { text: string; spinner?: boolean; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.centered}>
      {spinner && <ActivityIndicator color={t.muted} />}
      <Text style={[styles.centeredText, { color: t.muted }]}>{text}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  headerInner: { gap: 4, width: '100%', maxWidth: 640 - 28, alignSelf: 'center' },
  back: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  title: { fontSize: 24, fontWeight: '800' },
  subtitle: { fontSize: 13 },
  listContent: { padding: 14, gap: 8, width: '100%', maxWidth: 640, alignSelf: 'center' },
  listHeader: { gap: 12, marginBottom: 2 },
  summary: { flexDirection: 'row', borderRadius: 16, paddingVertical: 14, paddingHorizontal: 8 },
  summaryItem: { flex: 1, alignItems: 'center', gap: 2 },
  summaryValue: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  summaryLabel: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  sortRow: { flexDirection: 'row', gap: 8 },
  sortChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  note: { fontSize: 12 },
  card: {
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  details: { gap: 10, marginTop: 12 },
  staleText: { color: '#B45309' },
  rank: { width: 18, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  info: { flex: 1, gap: 1 },
  name: { fontSize: 16, fontWeight: '700' },
  sub: { fontSize: 12 },
  priceCol: { alignItems: 'flex-end', maxWidth: '38%' },
  // flexShrink: long names/prices wrap or cut instead of running past the card edge.
  price: { fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  fuel: { fontSize: 11, fontWeight: '600', marginTop: 1, textAlign: 'right' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: '100%',
  },
  tagText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  others: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  otherPill: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, maxWidth: '100%' },
  otherFuel: { fontSize: 12, fontWeight: '600' },
  otherPrice: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 12 },
  go: { flex: 0, paddingHorizontal: 32 },
  btnText: { fontSize: 15, fontWeight: '800' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  centeredText: { fontSize: 15, textAlign: 'center' },
  retry: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
});
