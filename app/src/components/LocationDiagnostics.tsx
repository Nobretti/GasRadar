import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { locationReport } from '../lib/locationDiagnostics';
import { useTheme } from '../theme';

/** "Why is my location not working?": runs the checks and shows a report the user can share. */
export function LocationDiagnostics({
  visible,
  onClose,
  state,
}: {
  visible: boolean;
  onClose: () => void;
  state: () => { status: string; watching: boolean; errors: string[] };
}) {
  const t = useTheme();
  const [report, setReport] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    // Async: the report arrives once every check answered (up to ~45 s without signal).
    void Promise.resolve()
      .then(() => {
        if (live) setReport(null);
        return locationReport(state());
      })
      .then((r) => live && setReport(r));
    return () => {
      live = false;
    };
  }, [visible, state]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: t.bg }]}>
          <Text style={[styles.title, { color: t.text }]}>Diagnóstico da localização</Text>
          {report == null ? (
            <View style={styles.wait}>
              <ActivityIndicator color={t.muted} />
              <Text style={{ color: t.muted, textAlign: 'center' }}>
                A testar a localização… pode demorar até 30 s sem sinal.
              </Text>
            </View>
          ) : (
            <ScrollView style={styles.scroll}>
              <Text selectable style={[styles.report, { color: t.text }]}>
                {report}
              </Text>
            </ScrollView>
          )}
          <View style={styles.actions}>
            {report != null && (
              <Pressable
                onPress={() => Share.share({ message: report })}
                style={[styles.btn, { backgroundColor: t.surface }]}
                accessibilityRole="button"
              >
                <Text style={{ color: t.text, fontWeight: '700' }}>Partilhar</Text>
              </Pressable>
            )}
            <Pressable onPress={onClose} style={[styles.btn, { backgroundColor: t.chipActive }]} accessibilityRole="button">
              <Text style={{ color: t.chipActiveText, fontWeight: '700' }}>Fechar</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  card: { borderRadius: 18, padding: 18, gap: 12, maxHeight: '85%' },
  title: { fontSize: 17, fontWeight: '800' },
  wait: { alignItems: 'center', gap: 10, paddingVertical: 20 },
  scroll: { flexGrow: 0 },
  report: { fontSize: 12, lineHeight: 18, fontFamily: 'monospace' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  btn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
});
