# Android app (Capacitor)

The Android app is the same React build wrapped by Capacitor (`frontend/android/`). The web app is unchanged:
native-only code sits behind `isNative` (`frontend/src/native.ts`), so browsers never take those paths.

## What differs in the app

- **Login** — the API's httpOnly refresh cookie can't work cross-origin inside the app, so the app sends
  `X-Client: native`; the API then also returns `refreshToken` in the JSON body, and the app stores it with
  `@capacitor/preferences` and posts it back to `/auth/refresh` / `/auth/logout`. Tokens still rotate on every
  refresh. Web logins never receive the token in the body.
- **No service worker** in the app (assets are already bundled locally). Offline scanning still works: Dexie/IndexedDB
  run inside the WebView.
- **Camera** — `CAMERA` permission is declared for the QR scanner.
- **API address** — `frontend/.env.android` (`VITE_API_URL`). `10.0.2.2` is the Android emulator's alias for the
  host PC; on a real phone use the PC's LAN IP (e.g. `http://192.168.1.20:4000/api/v1`) and rebuild.
- **CORS** — the backend's `CORS_ORIGIN` must include the app's origin: `http://localhost` (dev config, see
  `capacitor.config.ts`) or `https://localhost` / `capacitor://localhost`.

## Building without Android Studio

Needs: JDK 21, the Android SDK command-line tools (`platforms;android-36`, `build-tools;36.0.0`, `platform-tools`)
and the Gradle wrapper that ships in `android/`. This machine's copies live in `E:\Android` (`jdk21`, `sdk`, `gradle`).

```bash
cd frontend
npm run build:android          # tsc + vite build --mode android + cap sync
cd android
export JAVA_HOME="E:\\Android\\jdk21" ANDROID_HOME="E:\\Android\\sdk" GRADLE_USER_HOME="E:\\Android\\gradle"
./gradlew.bat assembleDebug    # (or gradle.bat, see below)  → app/build/outputs/apk/debug/app-debug.apk
```

`android/local.properties` (`sdk.dir=E:/Android/sdk`, git-ignored) is machine-specific: create it on your own PC. If the Gradle wrapper's 10 s download times out on a slow link, download the Gradle zip yourself and run that Gradle directly (this machine: `E:/Android/gradle-8.14.3/bin/gradle.bat assembleDebug`).
Install on a phone with `adb install -r app-debug.apk`, or copy the file over and open it.

## Before publishing to Play

- Host the API on **https**, then in `capacitor.config.ts` drop `cleartext` and `androidScheme: 'http'`.
- Create a signing key and build `assembleRelease` / `bundleRelease`.
- Replace the default launcher icon and splash (`@capacitor/assets` can generate them from one image).
