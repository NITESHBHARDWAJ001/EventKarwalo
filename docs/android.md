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
- **API address** — `frontend/.env.android` (`VITE_API_URL`), currently the hosted backend `https://eventkarwalo.onrender.com/api/v1`. For local testing use your PC's LAN IP (`http://192.168.x.x:4000/api/v1`, or `10.0.2.2` on the emulator) and enable the commented `server: { androidScheme: 'http', cleartext: true }` block in `capacitor.config.ts`.
- **CORS** — the backend's `CORS_ORIGIN` must include the app's origin: `https://localhost` (default config), or `http://localhost` when using the http dev block.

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

- Create a signing key and build `assembleRelease` / `bundleRelease`.
- Replace the default launcher icon and splash (`@capacitor/assets` can generate them from one image).
