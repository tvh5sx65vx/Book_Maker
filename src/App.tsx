import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ScanProvider } from "./context/ScanContext";
import { getDatabase } from "./db/database";
import CameraScreen from "./screens/CameraScreen";
import CropScreen from "./screens/CropScreen";
import HomeScreen from "./screens/HomeScreen";
import PdfScreen from "./screens/PdfScreen";
import PagePreviewScreen from "./screens/PagePreviewScreen";
import ReviewScreen from "./screens/ReviewScreen";
import ScanSetupScreen from "./screens/ScanSetupScreen";
import type { RootStackParamList } from "./types";
import { colors } from "./ui/theme";

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getDatabase().then(() => {
      if (active) setReady(true);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Local storage could not be opened.");
    });
    return () => { active = false; };
  }, []);

  return <SafeAreaProvider>
    <StatusBar style="dark" />
    {error
      ? <View style={styles.errorScreen}>
        <Text style={styles.errorTitle}>Folio could not start.</Text>
        <Text style={styles.errorMessage}>{error}</Text>
        <Pressable onPress={() => { setError(""); setReady(false); getDatabase().then(() => setReady(true)).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Storage is unavailable.")); }} style={styles.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
      : !ready
        ? <View style={styles.loading}><ActivityIndicator size="large" color={colors.forest} /><Text style={styles.loadingText}>Opening your private scan library…</Text></View>
        : <ScanProvider>
          <NavigationContainer>
            <Stack.Navigator initialRouteName="Home" screenOptions={{
              headerShown: false,
              animation: "slide_from_right",
              contentStyle: { backgroundColor: colors.background },
            }}>
              <Stack.Screen name="Home" component={HomeScreen} />
              <Stack.Screen name="ScanSetup" component={ScanSetupScreen} />
              <Stack.Screen name="Camera" component={CameraScreen} />
              <Stack.Screen name="PagePreview" component={PagePreviewScreen} />
              <Stack.Screen name="Crop" component={CropScreen} />
              <Stack.Screen name="Review" component={ReviewScreen} />
              <Stack.Screen name="Pdf" component={PdfScreen} />
            </Stack.Navigator>
          </NavigationContainer>
        </ScanProvider>}
  </SafeAreaProvider>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: colors.secondary, fontSize: 12 },
  errorScreen: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", padding: 28 },
  errorTitle: { color: colors.ink, fontSize: 22, fontWeight: "800" },
  errorMessage: { color: colors.secondary, fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 8 },
  retry: { marginTop: 19, backgroundColor: colors.forest, borderRadius: 13, paddingHorizontal: 20, paddingVertical: 13 },
  retryText: { color: "white", fontWeight: "700" },
});
