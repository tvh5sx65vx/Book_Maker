import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { CornerCropper } from "../components/CornerCropper";
import { useScanProcessor } from "../hooks/useScanProcessor";
import { CROP_RATIOS, cornersForRatio, DEFAULT_CORNERS } from "../lib/corners";
import { useScanStore } from "../context/ScanContext";
import { persistScanImage } from "../services/localFiles";
import type { PageCorners, RootStackParamList, ScanPage } from "../types";
import { ActionButton, IconButton, Screen } from "../ui/Primitives";
import { colors, common } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "Crop">;

export default function CropScreen({ navigation, route }: Props) {
  const { scanId, imageUri, pageId, queueUris = [] } = route.params;
  const { pages, addPage, updatePage } = useScanStore();
  const processor = useScanProcessor();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const existing = pages.find((page) => page.id === pageId);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [corners, setCorners] = useState<PageCorners>(existing?.corners ?? DEFAULT_CORNERS);
  const [ratio, setRatio] = useState("Free");
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    Image.getSize(imageUri, (imageWidth, imageHeight) => {
      if (active) setDimensions({ width: imageWidth, height: imageHeight });
    }, () => {
      if (active) setMessage("This image could not be opened. Please take the photo again.");
    });
    return () => { active = false; };
  }, [imageUri]);

  const stage = useMemo(() => {
    if (!dimensions) return null;
    const aspect = dimensions.width / dimensions.height;
    const maxWidth = screenWidth - 44;
    const maxHeight = Math.min(screenHeight * 0.43, 420);
    const width = Math.min(maxWidth, maxHeight * aspect);
    return { width, height: width / aspect, aspect };
  }, [dimensions, screenHeight, screenWidth]);

  const selectRatio = (name: string) => {
    setRatio(name);
    if (name !== "Free") setCorners(cornersForRatio(name, stage?.aspect ?? 1));
  };

  const detect = async () => {
    setDetecting(true);
    setMessage("");
    try {
      setCorners(await processor.detect(imageUri));
      setRatio("Free");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Automatic page detection failed.");
    } finally {
      setDetecting(false);
    }
  };

  const confirm = async () => {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const current = existing;
      const mode = current?.mode ?? "blackwhite";
      const intensity = current?.intensity ?? 58;
      const rotation = current?.rotation ?? 0;
      const processedUri = await processor.process(scanId, imageUri, corners, mode, intensity, rotation);
      if (current) {
        await updatePage({ ...current, corners, processedUri });
      } else {
        const originalUri = await persistScanImage(scanId, imageUri);
        const page: ScanPage = {
          id: Crypto.randomUUID(),
          scanId,
          position: pages.filter((item) => item.scanId === scanId).length,
          originalUri,
          processedUri,
          mode,
          intensity,
          rotation,
          corners,
        };
        await addPage(page);
      }
      if (queueUris.length > 0) {
        navigation.replace("Crop", { scanId, imageUri: queueUris[0], queueUris: queueUris.slice(1) });
      } else if (pageId) {
        navigation.goBack();
      } else {
        navigation.goBack();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The page could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    navigation.goBack();
  };

  if (!stage) {
    return <Screen><View style={styles.center}><ActivityIndicator size="large" color={colors.forest} /><Text style={styles.loadingText}>Opening your page…</Text></View></Screen>;
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <IconButton icon="arrow-back" label="Back to camera" onPress={cancel} />
          <View style={styles.step}><Text style={styles.stepNumber}>02</Text><Text style={styles.stepText}>PAGE EDGES</Text></View>
          <View style={{ width: 42 }} />
        </View>
        <Text style={common.eyebrow}>CROP & STRAIGHTEN</Text>
        <Text style={[common.title, styles.title]}>Set your page corners.</Text>
        <Text style={styles.subtitle}>Drag each handle to the edge of the page. Only the area inside is kept.</Text>

        <View style={styles.photoStage}>
          <CornerCropper uri={imageUri} corners={corners} onChange={setCorners} width={stage.width} height={stage.height} />
        </View>

        <View style={styles.autoRow}>
          <View style={styles.autoCopy}><Ionicons name="scan-outline" size={16} color={colors.forestLight} /><Text style={styles.autoText}>Four movable corners · perspective corrected</Text></View>
          <Pressable onPress={() => void detect()} disabled={detecting} style={styles.autoButton}>
            {detecting ? <ActivityIndicator size="small" color={colors.forest} /> : <Ionicons name="sparkles-outline" size={15} color={colors.forest} />}
            <Text style={styles.autoButtonText}>Auto</Text>
          </Pressable>
        </View>

        <Text style={styles.ratioTitle}>CROP RATIO</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ratios}>
          {Object.keys(CROP_RATIOS).map((name) => <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityState={{ selected: ratio === name }}
            onPress={() => selectRatio(name)}
            style={[styles.ratioChip, ratio === name && styles.ratioSelected]}
          >
            <Text style={[styles.ratioText, ratio === name && styles.ratioTextSelected]}>{name}</Text>
          </Pressable>)}
        </ScrollView>

        {message ? <View accessibilityRole="alert" style={styles.error}><Ionicons name="alert-circle-outline" size={17} color={colors.danger} /><Text style={styles.errorText}>{message}</Text></View> : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={cancel} disabled={saving} style={styles.retake}>
            <Ionicons name="camera-reverse-outline" size={17} color={colors.forest} /><Text style={styles.retakeText}>Retake</Text>
          </Pressable>
          <ActionButton title={pageId ? "Apply crop" : "Use this page"} icon="checkmark" loading={saving} onPress={() => void confirm()} style={styles.confirm} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 22, paddingBottom: 26 },
  top: { ...common.header, paddingVertical: 8 },
  step: { alignItems: "center", flexDirection: "row", gap: 7 },
  stepNumber: { color: colors.forest, fontSize: 13, fontWeight: "800" },
  stepText: { color: colors.muted, fontSize: 9, letterSpacing: 1.3, fontWeight: "700" },
  title: { marginTop: 8 },
  subtitle: { color: colors.secondary, fontSize: 13, lineHeight: 20, marginTop: 6 },
  photoStage: { alignItems: "center", justifyContent: "center", marginTop: 22, backgroundColor: "#111915", borderRadius: 20, overflow: "hidden", minHeight: 250 },
  autoRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 13 },
  autoCopy: { flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 1 },
  autoText: { color: colors.secondary, fontSize: 10, fontWeight: "600" },
  autoButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 8, paddingHorizontal: 11, backgroundColor: colors.softLeaf, borderRadius: 10 },
  autoButtonText: { color: colors.forest, fontSize: 11, fontWeight: "700" },
  ratioTitle: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.2, marginTop: 22, marginBottom: 9 },
  ratios: { gap: 8, paddingBottom: 4 },
  ratioChip: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  ratioSelected: { backgroundColor: colors.forest, borderColor: colors.forest },
  ratioText: { color: colors.secondary, fontSize: 11, fontWeight: "700" },
  ratioTextSelected: { color: "#FFFFFF" },
  error: { flexDirection: "row", alignItems: "center", gap: 8, padding: 11, backgroundColor: "#FBEBE8", borderRadius: 12, marginTop: 13 },
  errorText: { color: colors.danger, fontSize: 11, flex: 1, lineHeight: 16 },
  actions: { flexDirection: "row", gap: 10, marginTop: 19, alignItems: "center" },
  retake: { minHeight: 52, borderRadius: 14, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  retakeText: { color: colors.forest, fontWeight: "700", fontSize: 12 },
  confirm: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 13 },
  loadingText: { color: colors.secondary, fontSize: 13 },
});
