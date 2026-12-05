import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

export const colors = { navy: '#102D49', blue: '#0068A9', pale: '#E7F4FB', text: '#16334F', muted: '#4B657C', white: '#FFFFFF', border: '#CADCE8', page: '#F3F7FA', red: '#AA293E' };
export const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: 18, gap: 14, paddingBottom: 28 },
  card: { borderRadius: 20, backgroundColor: colors.white, padding: 16, gap: 10, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  between: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.navy, fontSize: 30, fontWeight: '800' },
  h2: { color: colors.navy, fontSize: 19, fontWeight: '800' },
  body: { color: colors.text, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 14 },
  price: { color: colors.blue, fontSize: 17, fontWeight: '800' },
  input: { borderWidth: 1, borderColor: colors.border, color: colors.text, borderRadius: 12, padding: 12, minHeight: 48, fontSize: 16, backgroundColor: colors.white },
  button: { alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.blue },
  soft: { backgroundColor: colors.pale },
  buttonText: { color: colors.white, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  error: { color: colors.red, fontSize: 15 },
});

export function Button({ title, onPress, soft, disabled, label, selected }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled: !!disabled, selected }} onPress={onPress} disabled={disabled}
    style={({ pressed }) => [s.button, soft && s.soft, (pressed || disabled) && { opacity: 0.55 }]}>
    <Text style={[s.buttonText, soft && { color: colors.navy }]}>{title}</Text>
  </Pressable>;
}

export function Field({ label, ...props }) {
  return <View style={{ gap: 5 }}><Text style={s.muted}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={s.input} {...props} /></View>;
}

export function Message({ error, children }) {
  return <Text accessibilityLiveRegion="polite" style={error ? s.error : s.muted}>{children}</Text>;
}

export function Loading() {
  return <ActivityIndicator color={colors.blue} accessibilityLabel="Cargando" />;
}
