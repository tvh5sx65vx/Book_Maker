import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Slider from "@react-native-community/slider";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useScanProcessor } from "../hooks/useScanProcessor";
import { reorder } from "../lib/reorder";
import { useScanStore } from "../context/ScanContext";
import type { ProcessingMode, RootStackParamList, ScanPage } from "../types";
import { ActionButton, IconButton, Screen } from "../ui/Primitives";
import { colors, common } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "Review">;
const modes: { value: ProcessingMode; title: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "original", title: "Original", icon: "image-outline" },
  { value: "blackwhite", title: "B&W", icon: "contrast-outline" },
  { value: "grayscale", title: "Gray", icon: "moon-outline" },
  { value: "color", title: "Color", icon: "color-palette-outline" },
];

export default function ReviewScreen({ navigation, route }: Props) {
  const { scanId } = route.params;
  const { pages, loadScan, updatePage, removePage, reorderScanPages } = useScanStore();
  const processor = useScanProcessor();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [intensityValue, setIntensityValue] = useState(58);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanPages = useMemo(() => pages.filter((page) => page.scanId === scanId), [pages, scanId]);
  const selected = scanPages.find((page) => page.id === selectedId) ?? scanPages[0] ?? null;

  useFocusEffect(useCallback(() => {
    void loadScan(scanId);
  }, [loadScan, scanId]));

  useEffect(() => () => { if (debounce.current) clearTimeout(debounce.current); }, []);

  const applyProcessing = async (page: ScanPage, patch: Partial<ScanPage>) => {
    if (processingId) return;
    setProcessingId(page.id);
    setShowOriginal(false);
    const updated = { ...page, ...patch };
    try {
      const processedUri = await processor.process(scanId, updated.originalUri, updated.corners, updated.mode, updated.intensity, updated.rotation);
      await updatePage({ ...updated, processedUri });
    } catch (error) {
      Alert.alert("Couldn't process the page", error instanceof Error ? error.message : "Try another enhancement mode.");
    } finally {
      setProcessingId(null);
    }
  };

  const changeMode = (mode: ProcessingMode) => {
    if (selected) void applyProcessing(selected, { mode });
  };

  const changeIntensity = (value: number) => {
    setIntensityValue(Math.round(value));
    if (!selected || selected.mode !== "blackwhite") return;
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      void applyProcessing(selected, { intensity: Math.round(value) });
      debounce.current = null;
    }, 350);
  };

  const rotate = (degrees: number) => {
    if (selected) void applyProcessing(selected, { rotation: (selected.rotation + degrees + 360) % 360 });
  };

  const movePage = async (from: number, to: number) => {
    const ordered = reorder(scanPages, from, to);
    await reorderScanPages(scanId, ordered);
  };

  const confirmDelete = (page: ScanPage) => Alert.alert("Delete this page?", "This image will be removed from this scan.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => {
      void removePage(page.id);
      setSelectedId(null);
    } },
  ]);

  if (!selected) {
    return <Screen><View style={styles.empty}>
      <IconButton icon="arrow-back" label="Back to book details" onPress={() => navigation.navigate("ScanSetup", { scanId })} />
      <View style={styles.emptyIcon}><Ionicons name="document-text-outline" size={27} color={colors.forest} /></View>
      <Text style={styles.emptyTitle}>No pages in this scan yet.</Text>
      <ActionButton title="Scan pages" icon="camera-outline" onPress={() => navigation.navigate("Camera", { scanId })} />
    </View></Screen>;
  }

  const currentIndex = scanPages.findIndex((page) => page.id === selected.id);
  const previewUri = showOriginal ? selected.originalUri : selected.processedUri ?? selected.originalUri;

  return (
    <Screen>
      <View style={styles.top}>
        <IconButton icon="arrow-back" label="Back to book details" onPress={() => navigation.navigate("ScanSetup", { scanId })} />
        <View style={styles.topTitle}><Text style={styles.topEyebrow}>PAGE REVIEW</Text><Text style={styles.topCount}>{String(currentIndex + 1).padStart(2, "0")} / {String(scanPages.length).padStart(2, "0")}</Text></View>
        <IconButton icon="add" label="Scan another page" onPress={() => navigation.navigate("Camera", { scanId })} />
      </View>

      <View style={styles.previewCard}>
        <View style={styles.previewHeader}>
          <View><Text style={styles.previewPage}>PAGE {String(currentIndex + 1).padStart(2, "0")}</Text><Text style={styles.previewMode}>{processingId === selected.id ? "Updating preview…" : modeName(selected.mode)}</Text></View>
          <View style={styles.previewActions}>
            <Pressable onPress={() => setShowOriginal(true)} style={[styles.previewTab, showOriginal && styles.previewTabActive]}><Text style={[styles.previewTabText, showOriginal && styles.previewTabTextActive]}>Original</Text></Pressable>
            <Pressable onPress={() => setShowOriginal(false)} style={[styles.previewTab, !showOriginal && styles.previewTabActive]}><Text style={[styles.previewTabText, !showOriginal && styles.previewTabTextActive]}>Enhanced</Text></Pressable>
          </View>
        </View>
        <View style={styles.imageStage}>
          <Image source={{ uri: previewUri }} resizeMode="contain" style={styles.pagePreview} />
          {processingId === selected.id && <View style={styles.processing}><ActivityIndicator color={colors.forest} size="large" /><Text style={styles.processingText}>Enhancing page</Text></View>}
        </View>
        <View style={styles.pageActions}>
          <Pressable style={styles.smallAction} onPress={() => navigation.navigate("Crop", { scanId, pageId: selected.id, imageUri: selected.originalUri })}>
            <Ionicons name="crop-outline" size={17} color={colors.forest} /><Text style={styles.smallActionText}>Adjust corners</Text>
          </Pressable>
          <Pressable style={styles.smallAction} onPress={() => rotate(90)}>
            <Ionicons name="refresh-outline" size={17} color={colors.forest} /><Text style={styles.smallActionText}>Rotate</Text>
          </Pressable>
          <Pressable style={styles.smallAction} onPress={() => confirmDelete(selected)}>
            <Ionicons name="trash-outline" size={16} color={colors.danger} /><Text style={[styles.smallActionText, { color: colors.danger }]}>Delete</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView style={styles.controlsScroll} contentContainerStyle={styles.controls} showsVerticalScrollIndicator={false}>
        <View style={styles.modeHeading}><View><Text style={styles.controlTitle}>Make it readable.</Text><Text style={styles.controlSub}>Choose a look for this page.</Text></View>
          {selected.mode === "blackwhite" && <View style={styles.intensityBadge}><Text style={styles.intensityBadgeText}>{intensityValue}%</Text></View>}
        </View>
        <View style={styles.modeRow}>
          {modes.map((mode) => <Pressable
            key={mode.value}
            accessibilityRole="button"
            accessibilityState={{ selected: selected.mode === mode.value }}
            disabled={Boolean(processingId)}
            onPress={() => changeMode(mode.value)}
            style={[styles.modeChip, selected.mode === mode.value && styles.modeChipSelected]}
          >
            <Ionicons name={mode.icon} size={15} color={selected.mode === mode.value ? "#FFFFFF" : colors.secondary} />
            <Text style={[styles.modeText, selected.mode === mode.value && styles.modeTextSelected]}>{mode.title}</Text>
          </Pressable>)}
        </View>
        {selected.mode === "blackwhite" && <View style={styles.sliderBlock}>
          <View style={styles.sliderLabels}><Text style={styles.sliderEnd}>Natural detail</Text><Text style={styles.sliderEnd}>Crisp text</Text></View>
          <Slider
            accessibilityLabel="Black and white intensity"
            minimumValue={0}
            maximumValue={100}
            step={1}
            value={intensityValue}
            minimumTrackTintColor={colors.forest}
            maximumTrackTintColor="#DCE3DA"
            thumbTintColor={colors.forest}
            onValueChange={changeIntensity}
          />
          <Text style={styles.sliderHint}>Lower intensity keeps gray tones in diagrams and handwriting.</Text>
        </View>}

        <View style={styles.orderHeader}><View><Text style={styles.controlTitle}>Pages in your scan</Text><Text style={styles.controlSub}>Use arrows to set the final order.</Text></View>
          <Text style={styles.pageCount}>{scanPages.length} pages</Text></View>
        <FlatList
          horizontal
          data={scanPages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.thumbList}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item, index }) => (
            <Pressable onPress={() => { setSelectedId(item.id); setIntensityValue(item.intensity); setShowOriginal(false); }} style={[styles.thumb, item.id === selected.id && styles.thumbActive]}>
              <Image source={{ uri: item.processedUri ?? item.originalUri }} style={styles.thumbImage} resizeMode="cover" />
              <Text style={styles.thumbNumber}>{String(index + 1).padStart(2, "0")}</Text>
              <View style={styles.reorderButtons}>
                <Pressable accessibilityLabel={`Move page ${index + 1} earlier`} disabled={index === 0} onPress={() => void movePage(index, index - 1)} style={styles.reorderButton}><Ionicons name="chevron-back" size={12} color={index === 0 ? "#BCC5BD" : colors.forest} /></Pressable>
                <Pressable accessibilityLabel={`Move page ${index + 1} later`} disabled={index === scanPages.length - 1} onPress={() => void movePage(index, index + 1)} style={styles.reorderButton}><Ionicons name="chevron-forward" size={12} color={index === scanPages.length - 1 ? "#BCC5BD" : colors.forest} /></Pressable>
              </View>
            </Pressable>
          )}
        />
        <ActionButton title="Review PDF" icon="document-text-outline" onPress={() => navigation.navigate("Pdf", { scanId })} style={styles.pdfButton} />
      </ScrollView>
    </Screen>
  );
}

function modeName(mode: ProcessingMode) {
  return modes.find((option) => option.value === mode)?.title ?? "Enhanced";
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 13, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topTitle: { alignItems: "center" },
  topEyebrow: { color: colors.muted, fontSize: 8, letterSpacing: 1.4, fontWeight: "800" },
  topCount: { color: colors.ink, fontSize: 12, fontWeight: "800", marginTop: 3 },
  previewCard: { marginHorizontal: 18, backgroundColor: colors.surface, borderRadius: 19, overflow: "hidden", borderWidth: 1, borderColor: colors.line },
  previewHeader: { minHeight: 55, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  previewPage: { fontSize: 8, color: colors.muted, fontWeight: "800", letterSpacing: 1.1 },
  previewMode: { fontSize: 10, color: colors.ink, fontWeight: "700", marginTop: 3 },
  previewActions: { flexDirection: "row", backgroundColor: colors.background, borderRadius: 10, padding: 3 },
  previewTab: { paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8 },
  previewTabActive: { backgroundColor: colors.surface },
  previewTabText: { color: colors.muted, fontSize: 9, fontWeight: "600" },
  previewTabTextActive: { color: colors.forest, fontWeight: "800" },
  imageStage: { height: 225, backgroundColor: colors.canvas, alignItems: "center", justifyContent: "center", position: "relative" },
  pagePreview: { width: "100%", height: "100%" },
  processing: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#F4F4EFCC" },
  processingText: { color: colors.forest, fontSize: 11, fontWeight: "700" },
  pageActions: { flexDirection: "row", justifyContent: "space-around", borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 10 },
  smallAction: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 4, paddingHorizontal: 7 },
  smallActionText: { color: colors.forest, fontSize: 9, fontWeight: "700" },
  controlsScroll: { flex: 1, marginTop: 16 },
  controls: { paddingHorizontal: 21, paddingBottom: 28 },
  modeHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  controlTitle: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  controlSub: { color: colors.muted, fontSize: 10, marginTop: 3 },
  intensityBadge: { backgroundColor: colors.softLeaf, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9 },
  intensityBadgeText: { color: colors.forest, fontSize: 10, fontWeight: "800" },
  modeRow: { flexDirection: "row", gap: 6, marginTop: 12 },
  modeChip: { flex: 1, minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, borderRadius: 11, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  modeChipSelected: { backgroundColor: colors.forest, borderColor: colors.forest },
  modeText: { fontSize: 9, color: colors.secondary, fontWeight: "700" },
  modeTextSelected: { color: "#FFFFFF" },
  sliderBlock: { marginTop: 10, paddingHorizontal: 2 },
  sliderLabels: { flexDirection: "row", justifyContent: "space-between" },
  sliderEnd: { color: colors.secondary, fontSize: 9, fontWeight: "600" },
  sliderHint: { color: colors.muted, fontSize: 9, marginTop: -4 },
  orderHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 20 },
  pageCount: { color: colors.forestLight, fontSize: 10, fontWeight: "800" },
  thumbList: { gap: 9, paddingVertical: 11 },
  thumb: { width: 65, height: 83, borderRadius: 10, borderWidth: 2, borderColor: "transparent", backgroundColor: colors.canvas, overflow: "hidden" },
  thumbActive: { borderColor: colors.forestLight },
  thumbImage: { width: "100%", height: 57 },
  thumbNumber: { position: "absolute", left: 4, bottom: 4, color: colors.forest, fontSize: 8, fontWeight: "800", backgroundColor: "#FFFFFFD9", borderRadius: 5, paddingHorizontal: 4, paddingVertical: 2 },
  reorderButtons: { position: "absolute", top: 3, right: 3, gap: 2 },
  reorderButton: { width: 19, height: 19, alignItems: "center", justifyContent: "center", borderRadius: 7, backgroundColor: "#FFFFFFE8" },
  pdfButton: { marginTop: 4 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 13 },
  emptyIcon: { marginTop: 10, width: 55, height: 55, borderRadius: 18, backgroundColor: colors.softLeaf, alignItems: "center", justifyContent: "center" },
  emptyTitle: { ...common.subtitle, color: colors.ink, marginBottom: 10 },
});
