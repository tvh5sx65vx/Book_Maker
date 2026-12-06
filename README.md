# Folio Scanner

Folio is a native Android document scanner built with Expo and React Native. Pages, scans, and PDFs stay in the app's local storage. No account or network connection is required to scan.

## Develop

```sh
npm ci
npx expo prebuild --platform android
npx expo run:android
```

Use an Android device or emulator. Camera access is requested by Android when the camera screen opens.

## Android build

Every push and pull request runs typechecking, lint, unit tests, and a clean Android release build in GitHub Actions. Download the installable APK from the `folio-android-apk` artifact on a successful Actions run.

```sh
npm run android:ci
```

The app stores scan metadata and page order in SQLite, and image/PDF files in its private app document directory.
