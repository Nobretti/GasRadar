import { useQuery } from '@tanstack/react-query';
import type { GeocodeResult } from '@gasradar/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Keyboard, Pressable, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import { api } from '../api/client';
import { useTheme } from '../theme';

interface Props {
  near: { lat: number; lng: number } | null;
  activeLabel: string | null; // label of the current searched place, if any
  onSelect: (r: GeocodeResult) => void;
  onClear: () => void;
  right?: React.ReactNode;
  /** Just the input: no app icon, pill-shaped (the desktop search floating over the map). */
  bare?: boolean;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Waze-style search: type an address/street/place, pick a suggestion. */
export function SearchBar({ near, activeLabel, onSelect, onClear, right, bare }: Props) {
  const t = useTheme();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const q = useDebounced(text.trim(), 350);

  const { data, isFetching, isError } = useQuery({
    queryKey: ['geocode', q, near && Math.round(near.lat * 10), near && Math.round(near.lng * 10)],
    queryFn: ({ signal }) => api.geocode(q, near, signal),
    enabled: focused && q.length >= 3,
    staleTime: 10 * 60_000,
  });

  const showList = focused && q.length >= 3;
  const value = focused ? text : activeLabel ?? text;

  return (
    <View style={{ zIndex: 10 }}>
      <View
        style={[
          styles.bar,
          bare && styles.barBare,
          // The whole pill shows focus (the input's own browser outline is turned off).
          bare && { borderColor: focused ? t.primary : 'transparent' },
          { backgroundColor: t.bg, shadowColor: t.shadow },
        ]}
      >
        {!bare && <Image source={require('../../assets/logo.png')} style={styles.logo} accessibilityLabel="GasRadar" />}
        <TextInput
          value={value}
          onChangeText={setText}
          onFocus={() => {
            setFocused(true);
            if (activeLabel) setText(activeLabel);
          }}
          // Delay so a click on a suggestion lands before the list unmounts (web fires blur on mousedown).
          onBlur={() => setTimeout(() => setFocused(false), 200)}
          placeholder="Procurar morada ou local"
          accessibilityLabel="Procurar morada ou local"
          placeholderTextColor={t.muted}
          style={[styles.input, bare && NO_OUTLINE, { color: t.text }]}
          returnKeyType="search"
          autoCorrect={false}
          onSubmitEditing={() => data?.[0] && pick(data[0])}
        />
        {isFetching && <ActivityIndicator size="small" color={t.muted} />}
        {(value.length > 0 || activeLabel) && (
          <Pressable
            hitSlop={10}
            accessibilityLabel="Limpar pesquisa"
            onPress={() => {
              setText('');
              onClear();
              Keyboard.dismiss();
            }}
          >
            <Text style={[styles.clear, { color: t.muted }]}>✕</Text>
          </Pressable>
        )}
        {right}
      </View>
      {showList && (
        <View style={[styles.list, bare && styles.listBare, { backgroundColor: t.bg, shadowColor: t.shadow }]}>
          {isError ? (
            <Text style={[styles.empty, { color: t.muted }]}>Pesquisa indisponível. Tente novamente.</Text>
          ) : data && data.length === 0 && !isFetching ? (
            <Text style={[styles.empty, { color: t.muted }]}>Sem resultados em Portugal.</Text>
          ) : (
            <FlatList
              keyboardShouldPersistTaps="handled"
              data={data ?? []}
              keyExtractor={(r, i) => `${r.lat},${r.lng},${i}`}
              renderItem={({ item }) => (
                <Pressable onPress={() => pick(item)} style={({ pressed }) => [styles.item, pressed && { backgroundColor: t.surface }]}>
                  <Text style={[styles.itemLabel, { color: t.text }]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  {item.sublabel && (
                    <Text style={[styles.itemSub, { color: t.muted }]} numberOfLines={1}>
                      {item.sublabel}
                    </Text>
                  )}
                </Pressable>
              )}
            />
          )}
        </View>
      )}
    </View>
  );

  function pick(r: GeocodeResult) {
    setText('');
    setFocused(false);
    Keyboard.dismiss();
    onSelect(r);
  }
}

/**
 * Web: no rectangular browser focus ring inside the rounded bar (the bar's border shows focus).
 * Chrome draws its "auto" ring even at outline-width 0, and RN's types don't list 'none'.
 */
const NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle;

const shadow = { shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 };

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, paddingHorizontal: 14, height: 52, gap: 8, ...shadow },
  barBare: { borderRadius: 26, paddingHorizontal: 22, borderWidth: 2 },
  logo: { width: 32, height: 32, borderRadius: 8 },
  // minWidth 0: on web an input won't shrink below its default size, pushing `right` off-screen.
  input: { flex: 1, minWidth: 0, fontSize: 16, height: '100%' },
  clear: { fontSize: 16, paddingHorizontal: 4 },
  // Overlay below the bar so it doesn't push the chips/panel around.
  list: { position: 'absolute', top: 60, left: 0, right: 0, zIndex: 10, borderRadius: 16, maxHeight: 300, overflow: 'hidden', ...shadow },
  listBare: { borderRadius: 20 },
  item: { paddingHorizontal: 16, paddingVertical: 12 },
  itemLabel: { fontSize: 15, fontWeight: '600' },
  itemSub: { fontSize: 13, marginTop: 2 },
  empty: { padding: 16, fontSize: 14 },
});
