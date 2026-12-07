import { useRef, useState } from 'react';
import type { HostInstance } from 'react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../theme';

const PANEL_WIDTH = 300;

interface Props {
  /** Panel heading, also used in the trigger's accessibility label. */
  title: string;
  /** Text shown on the chip (e.g. "Galp, BP" or "Gasóleo +2"). */
  summary: string;
  /** Highlight the chip as an applied filter. */
  active: boolean;
  /** Optional header action, e.g. "Limpar". */
  headerAction?: { label: string; onPress: () => void; disabled?: boolean };
  /** Label of the bottom button that closes the panel. */
  doneLabel: string;
  /** Panel body: usually a list of <SelectRow>, or a loading/error state. */
  children: React.ReactNode;
}

/** Chip-styled trigger that opens an anchored multi-select panel. */
export function MultiSelectDropdown({ title, summary, active, headerAction, doneLabel, children }: Props) {
  const t = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const trigger = useRef<HostInstance>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);

  const open = () =>
    trigger.current?.measureInWindow((x, y, _w, h) => setAnchor({ x, y: y + h + 6 }));
  const close = () => setAnchor(null);

  // Keep the panel on screen.
  const left = anchor ? Math.max(8, Math.min(anchor.x, screenW - PANEL_WIDTH - 8)) : 0;
  const maxHeight = anchor ? Math.max(200, screenH - anchor.y - 24) : 0;

  return (
    <>
      <Pressable
        ref={trigger}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${summary}`}
        style={[styles.trigger, { backgroundColor: active ? t.chipActive : t.bg, shadowColor: t.shadow }]}
      >
        <Text style={[styles.triggerText, { color: active ? t.chipActiveText : t.text }]} numberOfLines={1}>
          {summary}
        </Text>
        <Text style={{ color: active ? t.chipActiveText : t.muted, fontSize: 11 }}>▼</Text>
      </Pressable>

      <Modal visible={anchor != null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Fechar" />
        {anchor && (
          <View
            style={[
              styles.panel,
              { top: anchor.y, left, maxHeight: Math.min(480, maxHeight), backgroundColor: t.bg, shadowColor: t.shadow },
            ]}
          >
            <View style={[styles.header, { borderBottomColor: t.border }]}>
              <Text style={[styles.title, { color: t.text }]}>{title}</Text>
              {headerAction && (
                <Pressable onPress={headerAction.onPress} hitSlop={8} disabled={headerAction.disabled}>
                  <Text style={{ color: headerAction.disabled ? t.muted : t.primary, fontWeight: '600' }}>
                    {headerAction.label}
                  </Text>
                </Pressable>
              )}
            </View>
            <ScrollView>{children}</ScrollView>
            <Pressable onPress={close} style={[styles.done, { backgroundColor: t.chipActive }]}>
              <Text style={{ color: t.chipActiveText, fontWeight: '700' }}>{doneLabel}</Text>
            </Pressable>
          </View>
        )}
      </Modal>
    </>
  );
}

/** A small section heading between rows of a MultiSelectDropdown panel (e.g. "Gasolina"). */
export function SelectGroupHeader({ label }: { label: string }) {
  const t = useTheme();
  return (
    <Text style={[styles.groupHeader, { color: t.muted }]} numberOfLines={1} accessibilityRole="header">
      {label.toUpperCase()}
    </Text>
  );
}

/** A checkbox row inside a MultiSelectDropdown panel. */
export function SelectRow({
  label,
  count,
  detail,
  checked,
  onPress,
  icon,
}: {
  label: string;
  count?: number;
  /** Muted text on the right, e.g. "DC rápido". Shown instead of `count`. */
  detail?: string;
  checked: boolean;
  onPress: () => void;
  icon?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.surface }]}
    >
      <View style={[styles.box, { borderColor: checked ? t.primary : t.border, backgroundColor: checked ? t.primary : 'transparent' }]}>
        {checked && <Text style={[styles.tick, { color: t.primaryText }]}>✓</Text>}
      </View>
      {icon}
      <Text style={[styles.rowLabel, { color: t.text }]} numberOfLines={1}>
        {label}
      </Text>
      {(detail ?? count) != null && (
        <Text style={[styles.rowDetail, { color: t.muted }]} numberOfLines={1}>
          {detail ?? count}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 200,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  triggerText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  panel: {
    position: 'absolute',
    width: PANEL_WIDTH,
    borderRadius: 16,
    overflow: 'hidden',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 9 },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 12, fontWeight: '900', lineHeight: 14 },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  rowDetail: { fontSize: 12, flexShrink: 1, maxWidth: '45%' },
  groupHeader: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 },
  done: { margin: 12, paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
});
