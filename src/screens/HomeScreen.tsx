import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useScanStore } from "../context/ScanContext";
import type { RootStackParamList, ScanSummary } from "../types";
import { ActionButton, IconButton, Logo, Screen } from "../ui/Primitives";
import { colors, common } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "Home">;

export default function HomeScreen({ navigation }: Props) {
  const { scans, refreshScans, startScan, deleteScan } = useScanStore();
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      await refreshScans();
    } finally {
      setLoading(false);
    }
  }, [refreshScans]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const begin = async () => {
    setStarting(true);
    try {
      const scanId = await startScan();
      navigation.navigate("Camera", { scanId });
    } catch (error) {
      Alert.alert("Couldn't start a scan", error instanceof Error ? error.message : "Local storage is unavailable.");
    } finally {
      setStarting(false);
    }
  };

  const openScan = (scan: ScanSummary) => {
    navigation.navigate(scan.pageCount ? "Review" : "Camera", { scanId: scan.id } as never);
  };

  const confirmDelete = (scan: ScanSummary) => {
    Alert.alert("Delete this scan?", "Its pages and PDF files will be removed from this device.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void deleteScan(scan.id) },
    ]);
  };

  const renderScan = ({ item }: { item: ScanSummary }) => (
    <Pressable onPress={() => openScan(item)} style={({ pressed }) => [styles.scanCard, pressed && { opacity: 0.8 }]}>
      <View style={styles.cover}>
        {item.coverUri
          ? <Image source={{ uri: item.coverUri }} resizeMode="cover" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
          : <Ionicons name="document-text-outline" size={27} color={colors.forestLight} />}
        <View style={styles.coverPage}><Text style={styles.coverPageText}>{String(item.pageCount).padStart(2, "0")}</Text></View>
      </View>
      <View style={styles.scanInfo}>
        <Text style={styles.scanTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.scanMeta}>{item.pageCount} {item.pageCount === 1 ? "page" : "pages"} · {formatDate(item.updatedAt)}</Text>
      </View>
      <IconButton
        icon="ellipsis-horizontal"
        label={`Delete ${item.title}`}
        onPress={() => confirmDelete(item)}
        style={styles.more}
      />
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </Pressable>
  );

  return (
    <Screen>
      <View style={styles.header}>
        <Logo />
        <View style={styles.privatePill}><Ionicons name="shield-checkmark-outline" size={13} color={colors.forestLight} /><Text style={styles.privateText}>ON-DEVICE</Text></View>
      </View>
      <FlatList
        data={scans}
        keyExtractor={(item) => item.id}
        renderItem={renderScan}
        refreshing={loading}
        onRefresh={() => void refresh()}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={<>
          <View style={styles.hero}>
            <View style={styles.heroCopy}>
              <Text style={common.eyebrow}>YOUR PAPER, MADE DIGITAL</Text>
              <Text style={styles.heroTitle}>Pages worth{`\n`}keeping.</Text>
              <Text style={styles.heroBody}>A careful scan, a clean PDF, all saved on this device.</Text>
            </View>
            <View style={styles.heroIllustration}>
              <View style={[styles.paper, styles.paperBack]} />
              <View style={styles.paper}>
                <View style={styles.paperMark}><Ionicons name="scan-outline" size={15} color={colors.forest} /></View>
                <View style={styles.rule} /><View style={styles.ruleLong} /><View style={styles.rule} /><View style={styles.ruleShort} />
                <View style={styles.stamp}><Text style={styles.stampText}>FOLIO</Text></View>
              </View>
            </View>
          </View>
          <ActionButton title="Start a new scan" icon="scan" loading={starting} onPress={() => void begin()} style={styles.newButton} />
          <View style={styles.sectionHeader}>
            <View><Text style={styles.sectionTitle}>Your scans</Text><Text style={styles.sectionSub}>Stored privately on your phone</Text></View>
            {scans.length > 0 && <Text style={styles.count}>{String(scans.length).padStart(2, "0")}</Text>}
          </View>
          {loading && scans.length === 0
            ? <ActivityIndicator color={colors.forest} style={{ marginTop: 24 }} />
            : scans.length === 0
              ? <View style={styles.empty}>
                <View style={styles.emptyIcon}><Ionicons name="documents-outline" size={24} color={colors.forestLight} /></View>
                <Text style={styles.emptyTitle}>Your library is ready.</Text>
                <Text style={styles.emptyBody}>Your first scan will live right here.</Text>
              </View>
              : <Text style={styles.scanListIntro}>RECENT</Text>}
        </>}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListFooterComponent={<View style={styles.footer}><Ionicons name="lock-closed-outline" size={13} color={colors.muted} /><Text style={styles.footerText}>Photos never leave your device.</Text></View>}
      />
    </Screen>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingTop: 8, paddingBottom: 8 },
  privatePill: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: colors.softLeaf },
  privateText: { color: colors.forestLight, fontSize: 8, fontWeight: "800", letterSpacing: 0.9 },
  list: { paddingHorizontal: 22, paddingBottom: 20 },
  hero: { minHeight: 225, backgroundColor: colors.softLeaf, borderRadius: 24, padding: 21, marginTop: 11, overflow: "hidden", flexDirection: "row", alignItems: "center" },
  heroCopy: { flex: 1, zIndex: 1 },
  heroTitle: { color: colors.ink, fontSize: 35, lineHeight: 39, fontWeight: "700", letterSpacing: -1.3, marginTop: 12 },
  heroBody: { color: colors.secondary, fontSize: 11, lineHeight: 17, maxWidth: 200, marginTop: 10 },
  heroIllustration: { width: 110, height: 165, justifyContent: "center", alignItems: "center", marginRight: -3 },
  paper: { position: "absolute", width: 88, height: 130, borderRadius: 5, backgroundColor: "#FFFEFA", padding: 12, transform: [{ rotate: "-7deg" }], elevation: 5, shadowColor: "#273A2D", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 8 } },
  paperBack: { backgroundColor: "#DED8C8", transform: [{ rotate: "9deg" }, { translateX: 9 }, { translateY: 3 }], elevation: 2 },
  paperMark: { width: 22, height: 22, borderRadius: 7, backgroundColor: "#E7EDE3", alignItems: "center", justifyContent: "center" },
  rule: { width: 52, height: 3, borderRadius: 2, backgroundColor: "#E8E8E1", marginTop: 10 },
  ruleLong: { width: 62, height: 3, borderRadius: 2, backgroundColor: "#E8E8E1", marginTop: 15 },
  ruleShort: { width: 38, height: 3, borderRadius: 2, backgroundColor: "#E8E8E1", marginTop: 10 },
  stamp: { position: "absolute", right: 9, bottom: 11, borderWidth: 1, borderColor: "#A4B79A", borderRadius: 4, padding: 4, transform: [{ rotate: "-7deg" }] },
  stampText: { color: colors.forestLight, fontSize: 6, letterSpacing: 1.2, fontWeight: "800" },
  newButton: { marginTop: 14 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 29, marginBottom: 13 },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },
  sectionSub: { color: colors.muted, fontSize: 10, marginTop: 3 },
  count: { color: colors.forestLight, fontSize: 13, fontWeight: "800" },
  empty: { borderWidth: 1, borderColor: colors.line, borderRadius: 19, backgroundColor: colors.surface, alignItems: "center", paddingVertical: 24 },
  emptyIcon: { width: 47, height: 47, borderRadius: 16, backgroundColor: colors.softLeaf, alignItems: "center", justifyContent: "center", marginBottom: 11 },
  emptyTitle: { color: colors.ink, fontWeight: "700", fontSize: 13 },
  emptyBody: { color: colors.muted, fontSize: 11, marginTop: 5 },
  scanListIntro: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.2, marginBottom: 9 },
  scanCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, backgroundColor: colors.surface, borderRadius: 17, borderWidth: 1, borderColor: colors.line },
  cover: { width: 49, height: 61, borderRadius: 9, overflow: "hidden", backgroundColor: colors.softLeaf, alignItems: "center", justifyContent: "center" },
  coverPage: { position: "absolute", bottom: 3, right: 3, backgroundColor: colors.forest, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4 },
  coverPageText: { color: "#FFFFFF", fontSize: 7, fontWeight: "800" },
  scanInfo: { flex: 1, gap: 5 },
  scanTitle: { color: colors.ink, fontSize: 12, fontWeight: "700" },
  scanMeta: { color: colors.muted, fontSize: 10 },
  more: { width: 34, height: 34, borderRadius: 11, backgroundColor: "transparent", borderWidth: 0 },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 22 },
  footerText: { color: colors.muted, fontSize: 10 },
});
