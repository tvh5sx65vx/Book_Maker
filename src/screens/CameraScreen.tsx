import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useScanStore } from "../context/ScanContext";
import type { RootStackParamList } from "../types";
import { IconButton, Screen } from "../ui/Primitives";
import { colors } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "Camera">;

export default function CameraScreen({ navigation, route }: Props) {
  const { scanId } = route.params;
  const camera = useRef<CameraView>(null);
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [taking, setTaking] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [message, setMessage] = useState("");
  const pages = useScanStore().pages.filter((page) => page.scanId === scanId);

  const capture = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        setMessage("Allow camera access in Android settings to scan a page.");
        return;
      }
    }
    if (!camera.current || taking) return;
    setTaking(true);
    setMessage("");
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.96, exif: false, skipProcessing: false });
      if (!photo?.uri) throw new Error("The camera did not return a photo.");
      navigation.navigate("Crop", { scanId, imageUri: photo.uri });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not capture this page.");
    } finally {
      setTaking(false);
    }
  };

  const pickImages = async () => {
    setSelecting(true);
    setMessage("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 1,
        selectionLimit: 30,
      });
      if (result.canceled || !result.assets.length) return;
      const [first, ...remaining] = result.assets;
      navigation.navigate("Crop", {
        scanId,
        imageUri: first.uri,
        queueUris: remaining.map((asset) => asset.uri),
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open your photos.");
    } finally {
      setSelecting(false);
    }
  };

  return (
    <Screen dark>
      <StatusBar style="light" />
      <View style={styles.screen}>
        <View style={styles.top}>
          <IconButton
            icon="close"
            label="Close camera"
            onPress={() => navigation.navigate("Home")}
            style={styles.topIcon}
            color="#FFFFFF"
          />
          <View style={styles.counter}><Text style={styles.counterValue}>{String(pages.length + 1).padStart(2, "0")}</Text><Text style={styles.counterLabel}>PAGE</Text></View>
          <IconButton
            icon="images-outline"
            label="Choose photos"
            onPress={() => void pickImages()}
            style={styles.topIcon}
            color="#FFFFFF"
          />
        </View>

        <View style={styles.cameraCard}>
          {permission?.granted && focused
            ? <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} active={focused} />
            : <View style={styles.permission}>
              <View style={styles.permissionIcon}><Ionicons name="camera-outline" size={29} color={colors.leaf} /></View>
              <Text style={styles.permissionTitle}>Frame the page</Text>
              <Text style={styles.permissionBody}>Use your camera or choose an existing image. You can adjust all four page corners next.</Text>
              <Pressable onPress={() => void requestPermission()} style={styles.allowButton}>
                <Text style={styles.allowText}>{permission?.granted ? "Opening camera…" : "Allow camera"}</Text>
                <Ionicons name="arrow-forward" size={17} color={colors.forest} />
              </Pressable>
            </View>}
          {permission?.granted && <View pointerEvents="none" style={styles.guides}>
            <View style={[styles.guideCorner, styles.guideTL]} />
            <View style={[styles.guideCorner, styles.guideTR]} />
            <View style={[styles.guideCorner, styles.guideBR]} />
            <View style={[styles.guideCorner, styles.guideBL]} />
            <Text style={styles.guideLabel}>FIT THE WHOLE PAGE IN FRAME</Text>
          </View>}
          <View style={styles.liveTag}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE PREVIEW</Text></View>
        </View>

        {message ? <View accessibilityRole="alert" style={styles.error}><Ionicons name="alert-circle-outline" size={17} color="#FFB7A9" /><Text style={styles.errorText}>{message}</Text></View> : null}
        <Text style={styles.hint}>{pages.length ? `${pages.length} page${pages.length === 1 ? "" : "s"} captured · capture the next page` : "Keep the page flat, centered, and well lit."}</Text>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose photos" onPress={() => void pickImages()} style={styles.sideButton} disabled={selecting}>
            {selecting ? <ActivityIndicator color={colors.leaf} /> : <Ionicons name="images-outline" size={22} color="#FFFFFF" />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Capture page"
            disabled={!permission?.granted || taking}
            onPress={() => void capture()}
            style={({ pressed }) => [styles.shutter, pressed && styles.shutterPressed, (!permission?.granted || taking) && styles.disabled]}
          >
            {taking ? <ActivityIndicator color={colors.forest} /> : <View style={styles.shutterInner} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Switch camera" onPress={() => setFacing((current) => current === "back" ? "front" : "back")} style={styles.sideButton}>
            <Ionicons name="camera-reverse-outline" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
        <Text style={styles.orderNote}>Each photo opens in crop review before it is added</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.forest, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 13 },
  top: { height: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topIcon: { backgroundColor: "#FFFFFF15", borderColor: "#FFFFFF25" },
  counter: { alignItems: "center", flexDirection: "row", gap: 7 },
  counterValue: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  counterLabel: { color: "#B8CCBE", fontSize: 9, letterSpacing: 1.1, fontWeight: "700" },
  cameraCard: { flex: 1, overflow: "hidden", borderRadius: 28, marginTop: 9, backgroundColor: "#101A15", position: "relative", maxHeight: 640 },
  permission: { flex: 1, padding: 28, alignItems: "center", justifyContent: "center" },
  permissionIcon: { width: 61, height: 61, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF14", marginBottom: 17 },
  permissionTitle: { color: "#FFFFFF", fontSize: 21, fontWeight: "700" },
  permissionBody: { color: "#C2D0C5", fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 8, maxWidth: 280 },
  allowButton: { backgroundColor: colors.leaf, minHeight: 47, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 17, borderRadius: 14, marginTop: 20 },
  allowText: { color: colors.forest, fontSize: 13, fontWeight: "800" },
  guides: { ...StyleSheet.absoluteFill, marginHorizontal: "8%", marginVertical: "10%", borderColor: "#FFFFFF55", borderWidth: 1, alignItems: "center", justifyContent: "center" },
  guideCorner: { position: "absolute", width: 22, height: 22, borderColor: "#D6F0C1" },
  guideTL: { left: -1, top: -1, borderLeftWidth: 3, borderTopWidth: 3 },
  guideTR: { right: -1, top: -1, borderRightWidth: 3, borderTopWidth: 3 },
  guideBR: { right: -1, bottom: -1, borderRightWidth: 3, borderBottomWidth: 3 },
  guideBL: { left: -1, bottom: -1, borderLeftWidth: 3, borderBottomWidth: 3 },
  guideLabel: { overflow: "hidden", color: "#FFFFFFE8", backgroundColor: "#14251BAB", paddingHorizontal: 11, paddingVertical: 7, borderRadius: 8, fontSize: 9, fontWeight: "700", letterSpacing: 1.1 },
  liveTag: { position: "absolute", left: 15, top: 15, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: "#111A16B8", borderRadius: 10 },
  liveDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: "#A6D38A" },
  liveText: { color: "#FFFFFF", fontSize: 8, letterSpacing: 1, fontWeight: "700" },
  hint: { color: "#D6E0D7", fontSize: 12, textAlign: "center", marginTop: 17 },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 29, paddingTop: 20, paddingBottom: 14 },
  sideButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 17, backgroundColor: "#FFFFFF16", borderWidth: 1, borderColor: "#FFFFFF20" },
  shutter: { width: 76, height: 76, borderRadius: 40, borderWidth: 3, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  shutterPressed: { transform: [{ scale: 0.96 }] },
  shutterInner: { width: 60, height: 60, borderRadius: 32, backgroundColor: "#FFFFFF" },
  disabled: { opacity: 0.45 },
  orderNote: { color: "#AFBFB3", fontSize: 10, textAlign: "center" },
  error: { flexDirection: "row", alignItems: "center", gap: 7, padding: 10, backgroundColor: "#793F3A", borderRadius: 12, marginTop: 12 },
  errorText: { color: "#FFE9E5", fontSize: 11, flex: 1, lineHeight: 16 },
});
