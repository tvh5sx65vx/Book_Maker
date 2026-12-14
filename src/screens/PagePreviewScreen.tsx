import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useScanProcessor } from "../hooks/useScanProcessor";
import { DEFAULT_CORNERS } from "../lib/corners";
import { useScanStore } from "../context/ScanContext";
import { persistScanImage } from "../services/localFiles";
import type { RootStackParamList, ScanPage } from "../types";
import { ActionButton, IconButton, Screen } from "../ui/Primitives";
import { colors, common } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "PagePreview">;

export default function PagePreviewScreen({ navigation, route }: Props) {
  const { scanId, imageUri } = route.params;
  const { pages, addPage } = useScanStore();
  const { detect, process } = useScanProcessor();
  const [corners, setCorners] = useState<ScanPage["corners"] | null>(null);
  const [processedUri, setProcessedUri] = useState<string | null>(null);
  const [working, setWorking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const keepProcessedFile = useRef(false);

  useEffect(() => {
    let active = true;
    let outputUri: string | null = null;
    const preparePreview = async () => {
      try {
        const detected = await detect(imageUri);
        const enhanced = await process(scanId, imageUri, detected, "blackwhite", 58, 0);
        outputUri = enhanced;
        if (active) {
          setCorners(detected);
          setProcessedUri(enhanced);
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "The page could not be detected.");
      } finally {
        if (active) setWorking(false);
      }
    };
    void preparePreview();
    return () => {
      active = false;
      if (outputUri && !keepProcessedFile.current) {
        if (typeof FileSystem.deleteAsync === "function") {
          void FileSystem.deleteAsync(outputUri, { idempotent: true }).catch((error: unknown) => {
            console.warn("Could not remove temporary page preview.", error);
          });
        }
      }
    };
  }, [detect, imageUri, process, scanId]);

  const retake = async () => {
    if (saving) return;
    try {
      await FileSystem.deleteAsync(imageUri, { idempotent: true });
    } catch (error) {
      Alert.alert("Couldn't discard this photo", error instanceof Error ? error.message : "Retake the page to replace it.");
    } finally {
      navigation.goBack();
    }
  };

  const edit = () => {
    if (saving) return;
    navigation.replace("Crop", {
      scanId,
      imageUri,
      initialCorners: corners ?? DEFAULT_CORNERS,
    });
  };

  const add = async () => {
    if (!corners || !processedUri || saving) return;
    setSaving(true);
    try {
      const originalUri = await persistScanImage(scanId, imageUri);
      const page: ScanPage = {
        id: Crypto.randomUUID(),
        scanId,
        position: pages.filter((item) => item.scanId === scanId).length,
        originalUri,
        processedUri,
        mode: "blackwhite",
        intensity: 58,
        rotation: 0,
        corners,
      };
      await addPage(page);
      keepProcessedFile.current = true;
      navigation.goBack();
    } catch (error) {
      Alert.alert("Couldn't add this page", error instanceof Error ? error.message : "Try adding the page again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <View style={styles.top}>
        <IconButton icon="arrow-back" label="Retake photo" onPress={() => void retake()} />
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>PAGE PREVIEW</Text>
          <Text style={styles.title}>Check your scan</Text>
        </View>
        <View style={{ width: 42 }} />
      </View>

      <View style={styles.content}>
        <Text style={styles.subtitle}>
          {corners ? "Page edges detected and corrected. Add it to your book or make a manual adjustment." : "Finding the page edges and preparing the scan preview…"}
        </Text>
        <View style={styles.preview}>
          {working
            ? <View style={styles.loading}><ActivityIndicator size="large" color={colors.leaf} /><Text style={styles.loadingText}>Detecting and straightening page…</Text></View>
            : <Image source={{ uri: processedUri ?? imageUri }} style={styles.image} resizeMode="contain" />}
        </View>

        {message ? <View accessibilityRole="alert" style={styles.error}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
          <Text style={styles.errorText}>{message} You can still edit the crop manually.</Text>
        </View> : null}

        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => void retake()} disabled={working || saving} style={styles.retake}>
            <Ionicons name="camera-reverse-outline" size={18} color={colors.forest} />
            <Text style={styles.retakeText}>Retake</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={edit} disabled={working || saving} style={styles.edit}>
            <Ionicons name="crop-outline" size={18} color={colors.forest} />
            <Text style={styles.editText}>Edit</Text>
          </Pressable>
        </View>
        <ActionButton
          title="Add page to book"
          icon="checkmark-circle-outline"
          loading={saving}
          disabled={working || !corners || !processedUri}
          onPress={() => void add()}
          style={styles.add}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { ...common.header, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 15 },
  heading: { alignItems: "center" },
  eyebrow: { color: colors.muted, fontSize: 8, letterSpacing: 1.4, fontWeight: "800" },
  title: { color: colors.ink, fontSize: 19, fontWeight: "800", marginTop: 3 },
  content: { flex: 1, paddingHorizontal: 21, paddingBottom: 24 },
  subtitle: { color: colors.secondary, fontSize: 12, lineHeight: 19, marginBottom: 13 },
  preview: { flex: 1, minHeight: 280, maxHeight: 570, borderRadius: 20, backgroundColor: "#111915", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
  loading: { alignItems: "center", gap: 12, padding: 22 },
  loadingText: { color: "#FFFFFF", fontSize: 12 },
  error: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, backgroundColor: "#FBEBE8", borderRadius: 12, marginTop: 12 },
  errorText: { color: colors.danger, fontSize: 11, flex: 1, lineHeight: 16 },
  actions: { flexDirection: "row", gap: 10, marginTop: 16 },
  retake: { flex: 1, minHeight: 49, borderRadius: 14, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  retakeText: { color: colors.forest, fontWeight: "700", fontSize: 12 },
  edit: { flex: 1, minHeight: 49, borderRadius: 14, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: colors.softLeaf },
  editText: { color: colors.forest, fontWeight: "700", fontSize: 12 },
  add: { marginTop: 10 },
});
