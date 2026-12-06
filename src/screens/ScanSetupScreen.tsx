import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useScanStore } from "../context/ScanContext";
import { persistScanImage } from "../services/localFiles";
import type { RootStackParamList, ScanSummary } from "../types";
import { ActionButton, IconButton, Logo, Screen } from "../ui/Primitives";
import { colors, common } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "ScanSetup">;

export default function ScanSetupScreen({ navigation, route }: Props) {
  const { scanId } = route.params;
  const { scans, refreshScans, loadScan } = useScanStore();
  const scan = scans.find((item) => item.id === scanId);

  useFocusEffect(useCallback(() => {
    void refreshScans();
    void loadScan(scanId);
  }, [loadScan, refreshScans, scanId]));

  if (!scan) {
    return <Screen><View style={styles.loading}><ActivityIndicator color={colors.forest} /></View></Screen>;
  }
  return <ScanSetupForm key={scan.id} navigation={navigation} scan={scan} />;
}

function ScanSetupForm({ navigation, scan }: Pick<Props, "navigation"> & { scan: ScanSummary }) {
  const { pages, updateScanDetails } = useScanStore();
  const { id: scanId } = scan;
  const [title, setTitle] = useState(scan.title === "Untitled scan" ? "" : scan.title);
  const [author, setAuthor] = useState(scan.author);
  const [description, setDescription] = useState(scan.description);
  const [coverUri, setCoverUri] = useState<string | null>(scan.coverUri);
  const [coverChanged, setCoverChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const pageCount = useMemo(() => pages.filter((page) => page.scanId === scanId).length, [pages, scanId]);

  const chooseCover = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [3, 4],
        quality: 0.9,
      });
      if (!result.canceled && result.assets[0]) {
        setCoverUri(result.assets[0].uri);
        setCoverChanged(true);
      }
    } catch (error) {
      Alert.alert("Couldn't open your photos", error instanceof Error ? error.message : "Try choosing another cover image.");
    }
  };

  const save = async (): Promise<boolean> => {
    if (!title.trim()) {
      Alert.alert("Add a book title", "Enter a name so you can find this scan in your library.");
      return false;
    }
    setSaving(true);
    try {
      let savedCover = coverUri;
      if (coverChanged && coverUri) savedCover = await persistScanImage(scanId, coverUri, "cover");
      await updateScanDetails(scanId, {
        title: title.trim(),
        author: author.trim(),
        description: description.trim(),
        coverUri: savedCover,
      });
      setCoverUri(savedCover);
      setCoverChanged(false);
      return true;
    } catch (error) {
      Alert.alert("Couldn't save book details", error instanceof Error ? error.message : "Your changes could not be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const startCamera = async () => {
    if (!await save()) return;
    navigation.navigate("Camera", { scanId });
  };

  const openReview = async () => {
    if (!await save()) return;
    navigation.navigate("Review", { scanId });
  };

  const removeCover = () => {
    setCoverUri(null);
    setCoverChanged(true);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          <IconButton icon="arrow-back" label="Back to library" onPress={() => navigation.navigate("Home")} />
          <Logo />
          <View style={{ width: 42 }} />
        </View>

        <Text style={common.eyebrow}>YOUR BOOK PROJECT</Text>
        <Text style={[common.title, styles.title]}>Give this scan a home.</Text>
        <Text style={styles.subtitle}>Add a few details now. You can update them any time.</Text>

        <View style={styles.coverSection}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose book cover" onPress={() => void chooseCover()} style={styles.coverPicker}>
            {coverUri
              ? <Image source={{ uri: coverUri }} style={styles.coverImage} resizeMode="cover" />
              : <View style={styles.coverPlaceholder}><Ionicons name="book-outline" size={29} color={colors.forestLight} /><Text style={styles.coverPrompt}>Add cover</Text></View>}
            <View style={styles.coverEdit}><Ionicons name="camera-outline" size={14} color="#FFFFFF" /></View>
          </Pressable>
          <View style={styles.coverCopy}>
            <Text style={styles.fieldHeading}>BOOK COVER</Text>
            <Text style={styles.coverDescription}>Choose a cover photo from your library. It stays on this device.</Text>
            {coverUri && <Pressable accessibilityRole="button" onPress={removeCover} style={styles.removeCover}><Ionicons name="close-circle-outline" size={14} color={colors.danger} /><Text style={styles.removeCoverText}>Remove cover</Text></Pressable>}
          </View>
        </View>

        <View style={styles.form}>
          <Text style={styles.fieldLabel}>Book or document name <Text style={styles.required}>*</Text></Text>
          <TextInput
            accessibilityLabel="Book or document name"
            autoCapitalize="sentences"
            maxLength={100}
            onChangeText={setTitle}
            placeholder="e.g. Biology, Volume One"
            placeholderTextColor={colors.muted}
            returnKeyType="next"
            style={styles.input}
            value={title}
          />

          <Text style={styles.fieldLabel}>Author <Text style={styles.optional}>OPTIONAL</Text></Text>
          <TextInput
            accessibilityLabel="Author"
            autoCapitalize="words"
            maxLength={80}
            onChangeText={setAuthor}
            placeholder="Author or publisher"
            placeholderTextColor={colors.muted}
            returnKeyType="next"
            style={styles.input}
            value={author}
          />

          <Text style={styles.fieldLabel}>Notes <Text style={styles.optional}>OPTIONAL</Text></Text>
          <TextInput
            accessibilityLabel="Book notes"
            maxLength={500}
            multiline
            onChangeText={setDescription}
            placeholder="Subject, edition, or anything you want to remember"
            placeholderTextColor={colors.muted}
            style={[styles.input, styles.notes]}
            textAlignVertical="top"
            value={description}
          />
        </View>

        <View style={styles.projectMeta}>
          <View style={styles.metaIcon}><Ionicons name="documents-outline" size={17} color={colors.forest} /></View>
          <View style={styles.metaCopy}><Text style={styles.metaTitle}>{pageCount} {pageCount === 1 ? "page" : "pages"} captured</Text><Text style={styles.metaSubtitle}>You can add, crop, and reorder pages later.</Text></View>
        </View>

        <ActionButton title={pageCount ? "Continue scanning" : "Start scanning"} icon="camera-outline" loading={saving} onPress={() => void startCamera()} style={styles.primary} />
        {pageCount > 0 && <ActionButton title="Review captured pages" icon="albums-outline" secondary disabled={saving} onPress={() => void openReview()} style={styles.reviewButton} />}
        <Text style={styles.privacy}><Ionicons name="lock-closed-outline" size={12} color={colors.muted} /> Details and pages are stored privately on your phone.</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 22, paddingBottom: 32 },
  top: { ...common.header, paddingVertical: 8 },
  title: { marginTop: 9 },
  subtitle: { color: colors.secondary, fontSize: 13, lineHeight: 20, marginTop: 6 },
  coverSection: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 23, padding: 14, backgroundColor: colors.softLeaf, borderRadius: 19 },
  coverPicker: { width: 76, height: 96, overflow: "hidden", borderRadius: 11, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  coverImage: { width: "100%", height: "100%" },
  coverPlaceholder: { alignItems: "center", gap: 5 },
  coverPrompt: { color: colors.secondary, fontSize: 9, fontWeight: "700" },
  coverEdit: { position: "absolute", right: 5, bottom: 5, width: 25, height: 25, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  coverCopy: { flex: 1, gap: 7 },
  fieldHeading: { color: colors.forestLight, fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  coverDescription: { color: colors.secondary, fontSize: 11, lineHeight: 16 },
  removeCover: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
  removeCoverText: { color: colors.danger, fontSize: 10, fontWeight: "700" },
  form: { marginTop: 20 },
  fieldLabel: { color: colors.ink, fontSize: 12, fontWeight: "700", marginBottom: 7, marginTop: 13 },
  required: { color: colors.danger },
  optional: { color: colors.muted, fontSize: 8, letterSpacing: 0.8 },
  input: { minHeight: 49, borderRadius: 13, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 14, color: colors.ink, fontSize: 13 },
  notes: { minHeight: 92, paddingTop: 13 },
  projectMeta: { flexDirection: "row", alignItems: "center", gap: 11, marginTop: 20, padding: 14, backgroundColor: colors.surface, borderRadius: 15, borderWidth: 1, borderColor: colors.line },
  metaIcon: { width: 37, height: 37, borderRadius: 12, backgroundColor: colors.softLeaf, alignItems: "center", justifyContent: "center" },
  metaCopy: { flex: 1, gap: 3 },
  metaTitle: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  metaSubtitle: { color: colors.muted, fontSize: 9 },
  primary: { marginTop: 19 },
  reviewButton: { marginTop: 9 },
  privacy: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, color: colors.muted, fontSize: 9, marginTop: 15 },
});
