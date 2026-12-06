import type { PropsWithChildren, ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, common } from "./theme";

export function Screen({ children, dark = false }: PropsWithChildren<{ dark?: boolean }>) {
  return (
    <SafeAreaView style={[common.safe, dark && { backgroundColor: colors.forest }]} edges={["top", "left", "right"]}>
      {children}
    </SafeAreaView>
  );
}

export function Logo() {
  return <View style={common.logo}>
    <View style={common.logoMark}><Ionicons name="scan-outline" size={20} color={colors.leaf} /></View>
    <Text style={common.logoWord}>folio<Text style={{ color: colors.forestLight }}>.</Text></Text>
  </View>;
}

export function IconButton({
  icon,
  onPress,
  label,
  color = colors.ink,
  style,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  color?: string;
  style?: ViewStyle;
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    hitSlop={9}
    onPress={onPress}
    style={({ pressed }) => [{
      width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center",
      backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1,
      opacity: pressed ? 0.72 : 1,
    }, style]}
  ><Ionicons name={icon} size={19} color={color} /></Pressable>;
}

export function ActionButton({
  title,
  onPress,
  icon,
  secondary = false,
  disabled = false,
  loading = false,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  secondary?: boolean;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const foreground = secondary ? colors.forest : "#FFFFFF";
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled, busy: loading }}
    disabled={disabled || loading}
    onPress={onPress}
    style={({ pressed }) => [
      common.button,
      { backgroundColor: secondary ? colors.softLeaf : colors.forest, opacity: disabled ? 0.45 : pressed ? 0.82 : 1 },
      style,
    ]}
  >
    {loading
      ? <ActivityIndicator size="small" color={foreground} />
      : icon && <Ionicons name={icon} size={18} color={foreground} />}
    <Text style={[common.buttonText, { color: foreground }]}>{title}</Text>
  </Pressable>;
}

export function TopBar({ trailing }: { trailing?: ReactNode }) {
  return <View style={[common.header, { paddingTop: 3, paddingBottom: 11 }]}><Logo />{trailing}</View>;
}
