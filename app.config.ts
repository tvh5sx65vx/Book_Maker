import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Folio Scanner",
  slug: "folio-scanner",
  scheme: "folio",
  version: "1.0.0",
  orientation: "portrait",
  android: {
    package: "com.folio.scanner",
    versionCode: 1,
    permissions: ["CAMERA"],
    adaptiveIcon: {
      backgroundColor: "#18382D",
    },
  },
  plugins: [
    ["react-native-vision-camera", {
      cameraPermissionText: "Folio uses your camera to scan pages.",
      enableMicrophonePermission: false,
      enableFrameProcessors: true,
      enableCodeScanner: false,
    }],
    "expo-sqlite",
  ],
};

export default config;
