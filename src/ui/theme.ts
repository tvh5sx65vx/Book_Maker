import { StyleSheet } from "react-native";

export const colors = {
  background: "#F4F4EF",
  surface: "#FFFFFF",
  ink: "#202A25",
  secondary: "#64746A",
  muted: "#87948B",
  line: "#E3E8E1",
  forest: "#1C4436",
  forestLight: "#315D49",
  leaf: "#BED5AF",
  softLeaf: "#E7EDE3",
  canvas: "#E9ECE6",
  danger: "#AE5147",
  amber: "#C88D44",
};

export const common = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  screen: { flex: 1, paddingHorizontal: 22 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 10, paddingBottom: 19 },
  logo: { flexDirection: "row", alignItems: "center", gap: 9 },
  logoMark: { width: 34, height: 34, borderRadius: 12, borderBottomLeftRadius: 4, backgroundColor: colors.forest, alignItems: "center", justifyContent: "center" },
  logoWord: { color: colors.ink, fontSize: 22, fontWeight: "800", letterSpacing: -1.2 },
  eyebrow: { color: colors.forestLight, fontSize: 10, fontWeight: "700", letterSpacing: 1.5, textTransform: "uppercase" },
  title: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.7 },
  subtitle: { color: colors.secondary, fontSize: 14, lineHeight: 21 },
  card: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.line },
  button: { minHeight: 52, borderRadius: 14, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  buttonText: { fontSize: 14, fontWeight: "700" },
});
