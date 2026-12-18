import Ionicons from '@expo/vector-icons/Ionicons';
import type { EvStationResult, StationResult } from '@gasradar/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandDropdown } from '../components/BrandDropdown';
import { ConnectorDropdown, PowerDropdown } from '../components/EvDropdowns';
import { EvStationHero, EvStationRow } from '../components/EvStation';
import { FuelDropdown } from '../components/FuelDropdown';
import { LocationDiagnostics } from '../components/LocationDiagnostics';
import { ModeToggle } from '../components/ModeToggle';
import { SearchBar } from '../components/SearchBar';
import { StationHero } from '../components/StationHero';
import { StationMap } from '../components/StationMap';
import type { MapPoint, StationMapHandle } from '../components/StationMap.types';
import { StationRow } from '../components/StationRow';
import { DEFAULT_ORIGIN } from '../config';
import { brandColor } from '../lib/brands';
import { formatKw, speedColor } from '../lib/ev';
import { formatPrice } from '../lib/format';
import { takePendingFocus, useEvStations, useFuelStations } from '../lib/stationQueries';
import { distanceM, useUserLocation, type LatLng } from '../lib/useUserLocation';
import { usePrefs } from '../state/prefs';
import { useTheme } from '../theme';

type Origin = { kind: 'gps' } | { kind: 'search'; lat: number; lng: number; label: string };

// Stable empty lists, so memoised values don't recompute while a query has no data.
const NO_FUEL: StationResult[] = [];
const NO_EV: EvStationResult[] = [];

const PANEL_HEIGHT = 330;
const isWeb = Platform.OS === 'web';
const SIDEBAR_WIDTH = 420;
const WIDE_BREAKPOINT = 768;
/** Live GPS movement beyond this distance from the last framed spot reframes the map. */
const REFIT_MOVE_M = 1_000;

export default function NearbyScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const loc = useUserLocation();
  const [diagOpen, setDiagOpen] = useState(false);
  const map = useRef<StationMapHandle>(null);
  const { width } = useWindowDimensions();
  // Desktop / tablet landscape: results in a left sidebar instead of a bottom panel.
  const wide = width >= WIDE_BREAKPOINT;
  const mapPadding = wide
    ? { top: 96, right: 24, bottom: 24, left: SIDEBAR_WIDTH + 24 } // top: clear of the floating search
    : { top: insets.top + 130, right: 0, bottom: PANEL_HEIGHT, left: 0 };
  const [origin, setOrigin] = useState<Origin>({ kind: 'gps' });
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const center =
    origin.kind === 'search' ? { lat: origin.lat, lng: origin.lng } : loc.coords ?? (loc.status === 'loading' ? null : DEFAULT_ORIGIN);

  const ev = prefs.mode === 'ev';
  const fuelQuery = useFuelStations(center, !ev);
  const evQuery = useEvStations(center, ev);

  const query = ev ? evQuery : fuelQuery;
  const fuelStations = fuelQuery.data?.stations ?? NO_FUEL;
  const evStations = evQuery.data?.stations ?? NO_EV;
  // Fuel: ranked by price (first = cheapest). EV: ranked by distance (first = nearest).
  const items: { id: number; lat: number; lng: number }[] = ev ? evStations : fuelStations;
  const bestId = items[0]?.id ?? null;
  const selectedItemId = items.find((s) => s.id === selectedId)?.id ?? bestId;
  const selectedFuel: StationResult | undefined = ev ? undefined : fuelStations.find((s) => s.id === selectedItemId);
  const selectedEv = ev ? evStations.find((s) => s.id === selectedItemId) : undefined;

  const points: MapPoint[] = useMemo(
    () =>
      ev
        ? evStations.map((s) => ({
            id: s.id,
            lat: s.lat,
            lng: s.lng,
            label: s.max_power_kw != null ? formatKw(s.max_power_kw) : '⚡',
            dotColor: speedColor(s.max_power_kw),
            title: s.name,
          }))
        : fuelStations.map((s) => ({
            id: s.id,
            lat: s.lat,
            lng: s.lng,
            label: formatPrice(s.price).replace(' €', ''),
            dotColor: brandColor(s.brand),
            title: s.name,
          })),
    [ev, evStations, fuelStations],
  );

  // New results: select the best again and frame origin + best options. Small live GPS moves
  // leave the map and the user's selection alone; a move of more than REFIT_MOVE_M reframes.
  // The locate-me button (fixId) and any search/filter change refit.
  const activeData = ev ? evQuery.data : fuelQuery.data;
  const activeIsStale = ev ? evQuery.isPlaceholderData : fuelQuery.isPlaceholderData;
  const fitKey = JSON.stringify([
    ev,
    origin,
    origin.kind === 'gps' ? (loc.status === 'ok' ? 'gps' : loc.coords ? 'approx' : 'fallback') : '',
    loc.fixId,
    prefs.fuels,
    prefs.brands,
    prefs.radiusKm,
    prefs.ev,
  ]);
  const lastFitKey = useRef<string | null>(null);
  const lastFitCenter = useRef<LatLng | null>(null);
  useEffect(() => {
    if (!center || !activeData || activeIsStale) return;
    const farMove = lastFitCenter.current != null && distanceM(lastFitCenter.current, center) > REFIT_MOVE_M;
    if (lastFitKey.current === fitKey && !farMove) return; // small passive GPS movement
    lastFitKey.current = fitKey;
    lastFitCenter.current = center;
    setSelectedId(null);
    map.current?.fitTo([center, ...activeData.stations.slice(0, 6)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeData, activeIsStale, fitKey]);

  const focusStation = (id: number) => {
    setSelectedId(id);
    const s = items.find((x) => x.id === id);
    if (s) map.current?.focus(s);
  };

  // Back from the list screen with a station picked: show it on the map.
  useFocusEffect(
    useCallback(() => {
      const id = takePendingFocus();
      if (id == null) return;
      setSelectedId(id);
      const s = items.find((x) => x.id === id);
      if (s) map.current?.focus(s);
    }, [items]),
  );

  const openList = () => {
    if (!center) return;
    router.push({
      pathname: '/list',
      params: { lat: String(center.lat), lng: String(center.lng), label: origin.kind === 'search' ? origin.label : '' },
    });
  };

  const restFuel = useMemo(() => fuelStations.filter((s) => s.id !== selectedItemId), [fuelStations, selectedItemId]);
  const restEv = useMemo(() => evStations.filter((s) => s.id !== selectedItemId), [evStations, selectedItemId]);
  const hasSelection = ev ? selectedEv != null : selectedFuel != null;

  const locationBanner =
    (loc.status === 'denied' || loc.status === 'error' || loc.status === 'searching') && origin.kind === 'gps' ? (
      <Pressable
        onPress={isWeb ? undefined : () => setDiagOpen(true)}
        disabled={isWeb}
        accessibilityRole={isWeb ? undefined : 'button'}
        style={[styles.banner, { backgroundColor: wide ? t.surface : t.bg }, wide && styles.bannerInPanel]}
      >
        <Text style={{ color: t.text, fontSize: 13 }}>
          {loc.status === 'denied'
            ? 'Localização desativada — a mostrar Lisboa. Pesquise uma morada ou permita a localização.'
            : loc.status === 'searching'
              ? loc.coords
                ? 'À procura de sinal GPS — a mostrar a última posição conhecida.'
                : 'À procura de sinal GPS — a mostrar Lisboa entretanto.'
              : loc.coords
                ? 'GPS desligado — a mostrar a última posição conhecida. Ligue a localização para atualizar.'
                : 'Localização desligada — a mostrar Lisboa. Pesquise uma morada ou ligue a localização.'}
        </Text>
        {!isWeb && (
          <Text style={{ color: t.primary, fontSize: 12, fontWeight: '700', marginTop: 4 }}>Toque para ver o diagnóstico</Text>
        )}
      </Pressable>
    ) : null;

  const filtersButton = (
    <Pressable
      onPress={() => router.push('/filters')}
      accessibilityRole="button"
      accessibilityLabel="Filtros"
      style={({ pressed }) => [
        wide ? styles.inlineBtn : styles.fab,
        { backgroundColor: wide ? t.surface : t.bg, shadowColor: t.shadow, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name="options-outline" size={wide ? 18 : 22} color={t.text} />
    </Pressable>
  );

  // Phones: search + filter dropdowns float over the map. Desktop: the search floats centred over
  // the map, the dropdowns sit in the sidebar.
  const searchBar = (
    <SearchBar
      near={loc.coords}
      activeLabel={origin.kind === 'search' ? origin.label : null}
      onSelect={(r) => setOrigin({ kind: 'search', lat: r.lat, lng: r.lng, label: r.label })}
      onClear={() => setOrigin({ kind: 'gps' })}
      bare={wide}
    />
  );
  const filterChips = (
    <View style={wide ? undefined : styles.chips}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdowns}>
        {ev ? (
          <>
            <ConnectorDropdown value={prefs.ev.connectors} onChange={(connectors) => prefs.updateEv({ connectors })} />
            <PowerDropdown value={prefs.ev.minKw} onChange={(minKw) => prefs.updateEv({ minKw })} />
          </>
        ) : (
          <>
            <FuelDropdown value={prefs.fuels} onChange={(fuels) => prefs.update({ fuels })} />
            <BrandDropdown value={prefs.brands} onChange={(brands) => prefs.update({ brands })} />
          </>
        )}
        {wide && filtersButton}
      </ScrollView>
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: t.bg }]}>
      <StationMap
        ref={map}
        initialCenter={center ?? DEFAULT_ORIGIN}
        userLocation={loc.coords}
        searchPin={origin.kind === 'search' ? origin : null}
        points={points}
        bestId={bestId}
        selectedId={selectedItemId}
        onSelect={focusStation}
        padding={mapPadding}
      />

      {/* Top (phones): search + filters floating over the map */}
      {!wide && (
        <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          {searchBar}
          {filterChips}
          {locationBanner}
        </View>
      )}

      {/* Desktop: the search, centred over the map area (right of the sidebar). */}
      {wide && (
        <View style={styles.searchOverMap} pointerEvents="box-none">
          <View style={styles.searchOverMapBox}>{searchBar}</View>
        </View>
      )}

      {/* Map controls, bottom right above the panel: mode toggle, filters, locate-me. */}
      <View style={[styles.controls, { bottom: wide ? 24 : PANEL_HEIGHT + insets.bottom + 14 }]} pointerEvents="box-none">
        {!wide && <ModeToggle value={prefs.mode} onChange={(mode) => prefs.update({ mode })} />}
        {!wide && filtersButton}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="A minha localização"
          onPress={async () => {
            setOrigin({ kind: 'gps' });
            await loc.locate();
          }}
          // Long press: location diagnostics (why GPS isn't working on this phone).
          onLongPress={() => setDiagOpen(true)}
          style={({ pressed }) => [styles.fab, { backgroundColor: t.bg, shadowColor: t.shadow, opacity: pressed ? 0.7 : 1 }]}
        >
          {loc.status === 'loading' && origin.kind === 'gps' ? (
            <ActivityIndicator size="small" color="#2563EB" />
          ) : (
            <Text style={{ fontSize: 20, color: origin.kind === 'gps' && loc.status === 'ok' ? '#2563EB' : t.text }}>➤</Text>
          )}
        </Pressable>
      </View>

      <LocationDiagnostics visible={diagOpen} onClose={() => setDiagOpen(false)} state={loc.diagnosticsState} />

      {/* Phones: bottom panel. Desktop: full-height sidebar with header, search, results, sources. */}
      <View
        style={[
          styles.panel,
          wide
            ? [styles.sidebar, { borderRightColor: t.border }]
            : { height: PANEL_HEIGHT + insets.bottom, paddingBottom: insets.bottom },
          { backgroundColor: t.bg, shadowColor: t.shadow },
        ]}
      >
        {wide && (
          <>
            <View style={styles.sidebarHeader}>
              <Image source={require('../../assets/logo.png')} style={styles.appLogo} accessibilityLabel="" />
              <View style={styles.flex}>
                <Text style={[styles.appName, { color: t.text }]}>GasRadar</Text>
                <Text style={[styles.appTag, { color: t.muted }]} numberOfLines={1}>
                  {ev ? 'Postos de carregamento perto de si' : 'O combustível mais barato perto de si'}
                </Text>
              </View>
              <ModeToggle value={prefs.mode} onChange={(mode) => prefs.update({ mode })} flat />
            </View>
            <View style={styles.sidebarFilters}>{filterChips}</View>
            {locationBanner}
          </>
        )}
        {query.isPending && center == null ? (
          <Centered text="A obter a sua localização…" spinner />
        ) : query.isPending ? (
          <Centered text={ev ? 'A procurar postos de carregamento…' : 'A procurar postos…'} spinner />
        ) : query.isError ? (
          <Centered text={ev ? 'Não foi possível carregar os postos de carregamento.' : 'Não foi possível carregar os preços.'}>
            <Pressable onPress={() => query.refetch()} style={[styles.retry, { backgroundColor: t.chipActive }]}>
              <Text style={{ color: t.chipActiveText, fontWeight: '700' }}>Tentar novamente</Text>
            </Pressable>
          </Centered>
        ) : !hasSelection ? (
          <Centered
            text={
              ev
                ? prefs.ev.connectors.length || prefs.ev.minKw
                  ? 'Nenhum posto de carregamento com estas fichas ou potência por perto.'
                  : 'Nenhum posto de carregamento encontrado por perto.'
                : prefs.brands.length
                  ? 'Nenhum dos postos escolhidos com este combustível por perto.'
                  : 'Sem preços disponíveis nesta zona. A DGEG publica preços apenas para Portugal continental.'
            }
          />
        ) : (
          <>
            {query.isFetching && <ActivityIndicator style={styles.refreshing} size="small" color={t.muted} />}
            {selectedEv ? (
              <EvStationHero
                station={selectedEv}
                nearest={selectedEv.id === bestId}
                car={prefs.ev.car}
                allowed={prefs.ev.connectors}
              />
            ) : selectedFuel ? (
              <StationHero station={selectedFuel} cheapest={selectedFuel.id === bestId} />
            ) : null}
            {activeData?.widened && (
              <Text style={[styles.note, { color: t.muted }]}>
                Nada a {prefs.radiusKm} km — a mostrar num raio de {activeData.radius_km} km.
              </Text>
            )}
            <View style={[styles.divider, { backgroundColor: t.border }]} />
            <Pressable
              onPress={openList}
              accessibilityRole="link"
              accessibilityLabel="Ver lista completa"
              hitSlop={6}
              style={({ pressed }) => [styles.listLink, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.listLinkText, { color: t.primary }]}>Ver lista ›</Text>
            </Pressable>
            {ev ? (
              <FlatList
                data={restEv}
                keyExtractor={(s) => String(s.id)}
                renderItem={({ item }) => (
                  <EvStationRow
                    station={item}
                    car={prefs.ev.car}
                    allowed={prefs.ev.connectors}
                    onPress={() => focusStation(item.id)}
                  />
                )}
                showsVerticalScrollIndicator={false}
              />
            ) : (
              <FlatList
                data={restFuel}
                keyExtractor={(s) => String(s.id)}
                renderItem={({ item }) => (
                  <StationRow station={item} showFuel={prefs.fuels.length > 1} onPress={() => focusStation(item.id)} />
                )}
                showsVerticalScrollIndicator={false}
              />
            )}
          </>
        )}
        {wide && (
          <Text style={[styles.sources, { color: t.muted, borderTopColor: t.border }]}>
            Preços: DGEG — Preços dos Combustíveis Online · Mapa © OpenStreetMap
            {ev ? ' · Carregadores: Open Charge Map' : ''}
            {' · '}
            <Text style={{ color: t.primary }} onPress={() => router.push('/privacidade')} accessibilityRole="link">
              Privacidade
            </Text>
          </Text>
        )}
      </View>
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
  top: { position: 'absolute', left: 12, right: 12, top: 0, gap: 8, zIndex: 1000 },
  chips: { marginHorizontal: -12, paddingHorizontal: 12 },
  dropdowns: { gap: 8, paddingVertical: 4, paddingHorizontal: 2 },
  listLink: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 4 },
  listLinkText: { fontSize: 14, fontWeight: '700' },
  banner: { borderRadius: 12, padding: 10 },
  bannerInPanel: { marginBottom: 12 },
  controls: { position: 'absolute', right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  fab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 18,
    paddingHorizontal: 18,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  // Docked to the left edge, full height; the map fills the rest of the window.
  sidebar: {
    top: 0,
    left: 0,
    bottom: 0,
    right: undefined,
    width: SIDEBAR_WIDTH,
    borderRadius: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingTop: 18,
    paddingBottom: 10,
  },
  sidebarHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  appLogo: { width: 40, height: 40, borderRadius: 10 },
  appName: { fontSize: 20, fontWeight: '800' },
  appTag: { fontSize: 12 },
  sidebarFilters: { marginBottom: 12 },
  searchOverMap: { position: 'absolute', top: 18, left: SIDEBAR_WIDTH, right: 0, alignItems: 'center', paddingHorizontal: 24, zIndex: 1000 },
  searchOverMapBox: { width: '100%', maxWidth: 560 },
  inlineBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  sources: { fontSize: 11, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  refreshing: { position: 'absolute', right: 18, top: 18 },
  note: { fontSize: 12, marginTop: 6 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  centeredText: { fontSize: 15, textAlign: 'center' },
  retry: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
});
