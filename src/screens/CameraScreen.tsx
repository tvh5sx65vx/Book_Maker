import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Camera, useCameraDevice, useCameraFormat, useCameraPermission } from "react-native-vision-camera";
import * as FileSystem from "expo-file-system/legacy";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Polygon } from "react-native-svg";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useScanProcessor } from "../hooks/useScanProcessor";
import { useScanStore } from "../context/ScanContext";
import type { PageCorners, RootStackParamList } from "../types";
import { areCornersStable } from "../lib/liveDetection";
import { IconButton, Screen } from "../ui/Primitives";
import { colors } from "../ui/theme";

type Props = NativeStackScreenProps<RootStackParamList, "Camera">;

export default function CameraScreen({ navigation, route }: Props) {
  const { scanId } = route.params;
  const camera = useRef<Camera>(null);
  const isFocused = useIsFocused();
  const [facing, setFacing] = useState<"back" | "front">("back");
  const device = useCameraDevice(facing);
  const format = useCameraFormat(device, [
    { videoResolution: { width: 1280, height: 720 } },
    { fps: 30 },
    { photoResolution: "max" },
  ]);
  const { hasPermission, requestPermission } = useCameraPermission();
  const { detect } = useScanProcessor();
  const { pages } = useScanStore();
  const [taking, setTaking] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [torch, setTorch] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const [autoCapturing, setAutoCapturing] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [detectedCorners, setDetectedCorners] = useState<PageCorners | null>(null);
  const [message, setMessage] = useState("");
  const autoCaptureLock = useRef(false);
  const detectionInProgress = useRef(false);
  const previousCorners = useRef<PageCorners | null>(null);
  const steadyFrames = useRef(0);
  const scanPages = pages.filter((page) => page.scanId === scanId);

  useFocusEffect(useCallback(() => {
    autoCaptureLock.current = false;
    setAutoCapturing(false);
  }, []));

  const capture = useCallback(async (autoCorners?: PageCorners) => {
    if (!camera.current || taking || autoCaptureLock.current) return;
    autoCaptureLock.current = true;
    setTaking(true);
    setAutoScan(false);
    setDetectedCorners(null);
    setMessage("");
    try {
      const photo = await camera.current.takePhoto({ flash: torch ? "on" : "off", enableShutterSound: true });
      if (!photo.path) throw new Error("The camera did not save the photo.");
      const imageUri = photo.path.startsWith("file://") ? photo.path : `file://${photo.path}`;
      setAutoCapturing(Boolean(autoCorners));
      if (autoCorners) navigation.navigate("PagePreview", { scanId, imageUri });
      else navigation.navigate("Crop", { scanId, imageUri });
    } catch (error) {
      autoCaptureLock.current = false;
      setAutoCapturing(false);
      setMessage(error instanceof Error ? error.message : "Could not capture this page.");
    } finally {
      setTaking(false);
    }
  }, [navigation, scanId, taking, torch]);

  useEffect(() => {
    if (!autoScan || !isFocused || !hasPermission || !device || !cameraReady) return;
    let active = true;
    const inspectPreview = async () => {
      if (!camera.current || detectionInProgress.current || taking || autoCaptureLock.current) return;
      detectionInProgress.current = true;
      let snapshotUri: string | undefined;
      try {
        const activeCamera = camera.current;
        if (typeof activeCamera.takeSnapshot !== "function") {
          throw new Error("Automatic page detection is unavailable in this camera build.");
        }
        const snapshot = await activeCamera.takeSnapshot({ quality: 45 });
        snapshotUri = snapshot.path.startsWith("file://") ? snapshot.path : `file://${snapshot.path}`;
        const corners = await detect(snapshotUri);
        if (!active) return;
        setMessage("");
        const stable = areCornersStable(previousCorners.current, corners)
          ? steadyFrames.current + 1
          : 1;
        previousCorners.current = corners;
        steadyFrames.current = stable;
        setDetectedCorners(corners);
        if (stable >= 4) void capture(corners);
      } catch (error) {
        previousCorners.current = null;
        steadyFrames.current = 0;
        if (active && !(error instanceof Error && error.message.includes("No page outline found"))) {
          setMessage(error instanceof Error ? error.message : "Automatic page detection failed.");
        }
      } finally {
        try {
          if (snapshotUri) {
            if (typeof FileSystem.deleteAsync !== "function") {
              throw new Error("Temporary camera images could not be cleaned up on this device.");
            }
            await FileSystem.deleteAsync(snapshotUri, { idempotent: true });
          }
        } catch (error) {
          if (active) {
            setMessage(error instanceof Error ? error.message : "The camera preview could not be cleaned up.");
            setAutoScan(false);
          }
        } finally {
          detectionInProgress.current = false;
        }
      }
    };
    const timer = setInterval(() => void inspectPreview(), 800);
    void inspectPreview();
    return () => {
      active = false;
      clearInterval(timer);
      previousCorners.current = null;
      steadyFrames.current = 0;
    };
  }, [autoScan, cameraReady, capture, detect, device, hasPermission, isFocused, taking]);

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

  const toggleAutoScan = () => {
    autoCaptureLock.current = false;
    setDetectedCorners(null);
    setAutoCapturing(false);
    setMessage("");
    setAutoScan((active) => !active);
  };

  const permissionContent = !hasPermission
    ? <View style={styles.permission}>
      <View style={styles.permissionIcon}><Ionicons name="camera-outline" size={29} color={colors.leaf} /></View>
      <Text style={styles.permissionTitle}>Allow camera access</Text>
      <Text style={styles.permissionBody}>Folio uses the camera to scan pages and find their edges on your device.</Text>
      <Pressable onPress={() => void requestPermission()} style={styles.allowButton}>
        <Text style={styles.allowText}>Allow camera</Text>
        <Ionicons name="arrow-forward" size={17} color={colors.forest} />
      </Pressable>
    </View>
    : !device
      ? <View style={styles.permission}>
        <View style={styles.permissionIcon}><Ionicons name="alert-circle-outline" size={27} color={colors.leaf} /></View>
        <Text style={styles.permissionTitle}>Camera unavailable</Text>
        <Text style={styles.permissionBody}>This device does not have a supported camera.</Text>
      </View>
      : <Camera
        ref={camera}
        style={StyleSheet.absoluteFill}
        device={device}
        format={format}
        isActive={isFocused}
        photo
        outputOrientation="preview"
        androidPreviewViewType="texture-view"
        torch={torch ? "on" : "off"}
        onInitialized={() => setCameraReady(true)}
        onStopped={() => setCameraReady(false)}
        onError={(error) => {
          setCameraReady(false);
          setMessage(error.message);
        }}
      />;

  return (
    <Screen dark>
      <StatusBar style="light" />
      <View style={styles.screen}>
        <View style={styles.top}>
          <IconButton
            icon="arrow-back"
            label="Back to book details"
            onPress={() => navigation.navigate("ScanSetup", { scanId })}
            style={styles.topIcon}
            color="#FFFFFF"
          />
          <View style={styles.counter}><Text style={styles.counterValue}>{String(scanPages.length + 1).padStart(2, "0")}</Text><Text style={styles.counterLabel}>PAGE</Text></View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Review captured pages"
            onPress={() => navigation.navigate("Review", { scanId })}
            style={styles.reviewButton}
          >
            <Ionicons name="albums-outline" size={16} color={colors.forest} />
            <Text style={styles.reviewText}>Review</Text>
            {scanPages.length > 0 && <View style={styles.reviewCount}><Text style={styles.reviewCountText}>{scanPages.length}</Text></View>}
          </Pressable>
        </View>

        <View style={styles.cameraCard}>
          {permissionContent}
          {hasPermission && device && <View pointerEvents="none" style={styles.guides}>
            <View style={[styles.guideCorner, styles.guideTL]} />
            <View style={[styles.guideCorner, styles.guideTR]} />
            <View style={[styles.guideCorner, styles.guideBR]} />
            <View style={[styles.guideCorner, styles.guideBL]} />
            {detectedCorners && autoScan && <Svg style={StyleSheet.absoluteFill} viewBox="0 0 1 1" preserveAspectRatio="none">
              <Polygon
                points={[
                  `${detectedCorners.topLeft.x},${detectedCorners.topLeft.y}`,
                  `${detectedCorners.topRight.x},${detectedCorners.topRight.y}`,
                  `${detectedCorners.bottomRight.x},${detectedCorners.bottomRight.y}`,
                  `${detectedCorners.bottomLeft.x},${detectedCorners.bottomLeft.y}`,
                ].join(" ")}
                fill="#A6D38A22"
                stroke="#BFE8A4"
                strokeWidth={0.006}
              />
            </Svg>}
            <Text style={styles.guideLabel}>{autoScan ? "LOOKING FOR PAGE EDGES" : "FIT THE WHOLE PAGE IN FRAME"}</Text>
          </View>}
          {hasPermission && device && <View style={styles.cameraTools}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={torch ? "Turn flashlight off" : "Turn flashlight on"}
              onPress={() => setTorch((value) => !value)}
              style={[styles.cameraTool, torch && styles.cameraToolActive]}
            >
              <Ionicons name={torch ? "flash" : "flash-outline"} size={19} color="#FFFFFF" />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Switch camera" onPress={() => setFacing((current) => current === "back" ? "front" : "back")} style={styles.cameraTool}>
              <Ionicons name="camera-reverse-outline" size={20} color="#FFFFFF" />
            </Pressable>
          </View>}
          {autoCapturing && <View style={styles.detectedBanner}><ActivityIndicator size="small" color={colors.forest} /><Text style={styles.detectedText}>Page found · capturing…</Text></View>}
        </View>

        {message ? <View accessibilityRole="alert" style={styles.error}><Ionicons name="alert-circle-outline" size={17} color="#FFB7A9" /><Text style={styles.errorText}>{message}</Text></View> : null}
        <Text style={styles.hint}>
          {autoScan
            ? detectedCorners ? "Page edges found · hold still to capture" : "Keep the whole page inside the frame"
            : scanPages.length ? `${scanPages.length} page${scanPages.length === 1 ? "" : "s"} captured · capture the next page` : "Keep the page flat, centered, and well lit."}
        </Text>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose photos" onPress={() => void pickImages()} style={styles.sideButton} disabled={selecting || taking}>
            {selecting ? <ActivityIndicator color={colors.leaf} /> : <Ionicons name="images-outline" size={22} color="#FFFFFF" />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Capture page"
            disabled={!hasPermission || !device || taking || selecting}
            onPress={() => void capture()}
            style={({ pressed }) => [styles.shutter, pressed && styles.shutterPressed, (!hasPermission || !device || taking) && styles.disabled]}
          >
            {taking ? <ActivityIndicator color={colors.forest} /> : <View style={styles.shutterInner} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={autoScan ? "Stop automatic page capture" : "Automatically find and capture a page"}
            accessibilityState={{ selected: autoScan }}
            disabled={!hasPermission || !device || taking || selecting}
            onPress={toggleAutoScan}
            style={[styles.sideButton, autoScan && styles.autoActive]}
          >
            <Ionicons name={autoScan ? "scan" : "scan-outline"} size={22} color={autoScan ? colors.forest : "#FFFFFF"} />
          </Pressable>
        </View>
        <Text style={styles.orderNote}>{autoScan ? "Auto scan captures after the page edges stay steady" : "Each photo opens in crop review before it is added"}</Text>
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
  reviewButton: { height: 40, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, borderRadius: 13, backgroundColor: colors.leaf },
  reviewText: { color: colors.forest, fontSize: 10, fontWeight: "800" },
  reviewCount: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  reviewCountText: { color: colors.forest, fontSize: 9, fontWeight: "800" },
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
  cameraTools: { position: "absolute", left: 14, right: 14, top: 14, flexDirection: "row", justifyContent: "space-between" },
  cameraTool: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "#111A16B8", borderWidth: 1, borderColor: "#FFFFFF30" },
  cameraToolActive: { backgroundColor: "#C88D44" },
  detectedBanner: { position: "absolute", alignSelf: "center", top: 15, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 13, borderRadius: 13, backgroundColor: "#F4F4EFEE" },
  detectedText: { color: colors.forest, fontSize: 10, fontWeight: "800" },
  hint: { color: "#D6E0D7", fontSize: 12, textAlign: "center", marginTop: 17 },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 29, paddingTop: 20, paddingBottom: 14 },
  sideButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 17, backgroundColor: "#FFFFFF16", borderWidth: 1, borderColor: "#FFFFFF20" },
  autoActive: { backgroundColor: colors.leaf, borderColor: colors.leaf },
  shutter: { width: 76, height: 76, borderRadius: 40, borderWidth: 3, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  shutterPressed: { transform: [{ scale: 0.96 }] },
  shutterInner: { width: 60, height: 60, borderRadius: 32, backgroundColor: "#FFFFFF" },
  disabled: { opacity: 0.45 },
  orderNote: { color: "#AFBFB3", fontSize: 10, textAlign: "center" },
  error: { flexDirection: "row", alignItems: "center", gap: 7, padding: 10, backgroundColor: "#793F3A", borderRadius: 12, marginTop: 12 },
  errorText: { color: "#FFE9E5", fontSize: 11, flex: 1, lineHeight: 16 },
});
