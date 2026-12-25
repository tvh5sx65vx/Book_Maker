import { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useScanStore } from "../context/ScanContext";
import { makeScanDirectory } from "../services/localFiles";
import { fitImageWithin } from "../lib/pdfImageSize";
import { createNativePdf } from "../services/nativePdf";
import { savePdfToPublicFolder } from "../services/publicPdf";
import type { RootStackParamList } from "../types";
import { ActionButton, IconButton, Screen } from "../ui/Primitives";
import { colors, common } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "Pdf">;

export default function PdfScreen({ navigation, route }: Props) {
  const { scanId } = route.params;
  const { scans, pages, loadScan, savePdf } = useScanStore();
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportedUri, setExportedUri] = useState<string | null>(null);
  const scan = scans.find((item) => item.id === scanId);
  const scanPages = useMemo(() => pages.filter((page) => page.scanId === scanId), [pages, scanId]);

  useFocusEffect(useCallback(() => { void loadScan(scanId); }, [loadScan, scanId]));

  const createPdf = async () => {
    if (!scanPages.length || creating) return;
    setCreating(true);
    try {
      const directory = await makeScanDirectory(scanId);
      const safeName = (scan?.title ?? "folio-scan").replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "folio-scan";
      const uri = `${directory}${safeName}.pdf`;
      await FileSystem.deleteAsync(uri, { idempotent: true });

      if (Platform.OS === "android") {
        const imageUris: string[] = [];
        for (const [index, page] of scanPages.entries()) {
          const candidates = [...new Set([page.processedUri, page.originalUri].filter((value): value is string => Boolean(value)))];
          let validUri: string | undefined;
          for (const candidate of candidates) {
            const info = await FileSystem.getInfoAsync(candidate);
            if (info.exists && !info.isDirectory) {
              validUri = candidate;
              break;
            }
          }
          if (!validUri) throw new Error(`Page ${index + 1} image is missing. Re-crop or retake that page before creating the PDF.`);
          imageUris.push(validUri);
        }
        await createNativePdf(imageUris, uri);
      } else {
        let html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
        @page { size: A4; margin: 0; }
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; background: #fff; }
        .sheet { width: 210mm; height: 297mm; display: flex; align-items: center; justify-content: center; overflow: hidden; page-break-after: always; break-after: page; }
        .sheet:last-child { page-break-after: auto; break-after: auto; }
        img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
      </style></head><body>`;
        for (let index = 0; index < scanPages.length; index += 1) {
          const pageUri = scanPages[index].processedUri ?? scanPages[index].originalUri;
          const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) => {
            Image.getSize(pageUri, (imageWidth, imageHeight) => resolve({ width: imageWidth, height: imageHeight }), reject);
          });
          const target = fitImageWithin({ width, height });
          const actions = target.width === width && target.height === height ? [] : [{ resize: target }];
          const image = await manipulateAsync(pageUri, actions, {
            base64: true,
            compress: 0.72,
            format: SaveFormat.JPEG,
          });
          if (!image.base64) throw new Error(`Could not prepare page ${index + 1} for the PDF.`);
          html += `<section class="sheet"><img alt="Page ${index + 1}" src="data:image/jpeg;base64,${image.base64}" /></section>`;
        }
        html += "</body></html>";
        const result = await Print.printToFileAsync({
          html,
          width: 595,
          height: 842,
          margins: { top: 0, right: 0, bottom: 0, left: 0 },
        });
        await FileSystem.copyAsync({ from: result.uri, to: uri });
      }
      await savePdf(scanId, uri);
      if (Platform.OS === "android") await exportPdf(uri, safeName);
    } catch (error) {
      Alert.alert("PDF could not be created", error instanceof Error ? error.message : "Check that the scan pages are available and try again.");
    } finally {
      setCreating(false);
    }
  };

  const exportPdf = async (uri = scans.find((item) => item.id === scanId)?.pdfUri, name = scan?.title ?? "folio-scan") => {
    if (!uri || exporting) return;
    setExporting(true);
    try {
      const safeName = name.replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "folio-scan";
      const savedUri = await savePdfToPublicFolder(uri, `${safeName}.pdf`);
      if (!savedUri) {
        Alert.alert("PDF saved in Folio", "Folder access was not granted, so the PDF remains available in the app. You can try saving it to the device folder again.");
        return;
      }
      setExportedUri(savedUri);
      Alert.alert("PDF saved", `Saved to /storage/emulated/0/Folio Scanner/${safeName}.pdf`);
    } catch (error) {
      Alert.alert("Couldn't save to Folio Scanner", error instanceof Error ? error.message : "Choose the Android internal storage or Folio Scanner folder.");
    } finally {
      setExporting(false);
    }
  };

  const sharePdf = async () => {
    const uri = scans.find((item) => item.id === scanId)?.pdfUri;
    if (!uri) {
      Alert.alert("PDF not ready", "Create the PDF first.");
      return;
    }
    try {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: "Share your Folio scan" });
      } else {
        await Share.share({ url: uri, title: scan?.title ?? "Folio scan" });
      }
    } catch (error) {
      Alert.alert("Could not share PDF", error instanceof Error ? error.message : "Sharing is unavailable.");
    }
  };

  const pdfReady = Boolean(scan?.pdfUri);

  return (
    <Screen>
      <View style={styles.top}>
        <IconButton icon="arrow-back" label="Back to page review" onPress={() => navigation.goBack()} />
        <View style={styles.heading}><Text style={styles.eyebrow}>FINAL CHECK</Text><Text style={styles.title}>Your PDF</Text></View>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.summary}>
          <View style={styles.pdfIcon}><Ionicons name="document-text" size={23} color={colors.forest} /></View>
          <View style={styles.summaryCopy}><Text style={styles.name}>{scan?.title ?? "Folio scan"}</Text><Text style={styles.meta}>{scanPages.length} ordered {scanPages.length === 1 ? "page" : "pages"} · A4 PDF</Text></View>
          {pdfReady && <Ionicons name="checkmark-circle" size={20} color={colors.forestLight} />}
        </View>

        <Text style={styles.sectionTitle}>Page sequence</Text>
        <Text style={styles.sectionSub}>Your PDF keeps this exact order.</Text>
        <View style={styles.pagesCard}>
          {scanPages.map((page, index) => <View style={styles.pageRow} key={page.id}>
            <Text style={styles.pageIndex}>{String(index + 1).padStart(2, "0")}</Text>
            <Image source={{ uri: page.processedUri ?? page.originalUri }} style={styles.pageImage} resizeMode="cover" />
            <View style={styles.pageInfo}><Text style={styles.pageTitle}>Page {index + 1}</Text><Text style={styles.pageDetail}>{page.mode === "blackwhite" ? "Black & white" : page.mode === "grayscale" ? "Grayscale" : page.mode === "color" ? "Enhanced color" : "Original"}</Text></View>
            <Ionicons name="checkmark-circle" size={17} color={colors.forestLight} />
          </View>)}
        </View>

        <View style={styles.privacy}>
          <Ionicons name={exportedUri ? "checkmark-circle-outline" : "lock-closed-outline"} size={15} color={colors.forestLight} />
          <Text style={styles.privacyText}>{exportedUri ? "PDF also saved in /Folio Scanner on your device." : "PDF saved in this app. Your pages stay private."}</Text>
        </View>
        {pdfReady
          ? <>
            <ActionButton title="Share PDF" icon="share-outline" onPress={() => void sharePdf()} style={styles.primary} />
            {Platform.OS === "android" && <ActionButton
              title={exportedUri ? "Save another copy to device folder" : "Save to Folio Scanner folder"}
              icon="folder-open-outline"
              secondary
              loading={exporting}
              onPress={() => void exportPdf()}
              style={styles.secondary}
            />}
          </>
          : <ActionButton title="Create PDF" icon="document-text-outline" loading={creating} disabled={scanPages.length === 0} onPress={() => void createPdf()} style={styles.primary} />}
        <ActionButton title="Back to edit pages" icon="create-outline" secondary onPress={() => navigation.navigate("Review", { scanId })} style={styles.secondary} />
        <Text style={styles.tip}>Each page is placed on an A4 sheet and scaled without stretching.</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 15, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heading: { alignItems: "center" },
  eyebrow: { color: colors.muted, fontSize: 8, letterSpacing: 1.4, fontWeight: "800" },
  title: { color: colors.ink, fontSize: 21, fontWeight: "800", marginTop: 2 },
  content: { paddingHorizontal: 21, paddingBottom: 30 },
  summary: { backgroundColor: colors.softLeaf, borderRadius: 19, padding: 16, flexDirection: "row", alignItems: "center", gap: 12, marginTop: 2 },
  pdfIcon: { width: 45, height: 45, borderRadius: 15, backgroundColor: "#FFFFFFB8", alignItems: "center", justifyContent: "center" },
  summaryCopy: { flex: 1 },
  name: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  meta: { color: colors.secondary, fontSize: 10, marginTop: 4 },
  sectionTitle: { ...common.title, fontSize: 17, marginTop: 24 },
  sectionSub: { color: colors.muted, fontSize: 10, marginTop: 4, marginBottom: 12 },
  pagesCard: { backgroundColor: colors.surface, borderRadius: 17, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12 },
  pageRow: { minHeight: 75, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  pageIndex: { color: colors.forestLight, width: 19, fontSize: 10, fontWeight: "800" },
  pageImage: { width: 38, height: 52, borderRadius: 6, backgroundColor: colors.canvas },
  pageInfo: { flex: 1, gap: 4 },
  pageTitle: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  pageDetail: { color: colors.muted, fontSize: 9 },
  privacy: { flexDirection: "row", alignItems: "center", gap: 7, justifyContent: "center", marginVertical: 17 },
  privacyText: { color: colors.secondary, fontSize: 10, fontWeight: "600" },
  primary: { marginTop: 2 },
  secondary: { marginTop: 9 },
  tip: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: "center", marginTop: 13, paddingHorizontal: 20 },
});
