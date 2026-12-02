# Build the Ballast Android app

Ballast is wrapped with Capacitor so the same web app can be sideloaded as an APK. Nothing here is published to the Play Store.

The GitHub Pages site stays on `npm run build`. That build uses relative asset URLs, so it still loads at `https://calebc61.github.io/ballast/`. The app uses a separate build, `npm run build:app` (`vite build --mode app`). That build is also relative, rooted at the Android WebView, and it does not use a `/ballast/` prefix.

No signing key is stored in this repo. The release APK produced here is unsigned. Sign it on your own machine.

## One-time tools

- Node.js 22
- JDK 21
- The Android SDK, with platform `android-36` and build-tools `36.0.0` (Android Studio or `sdkmanager`)
- `ANDROID_HOME` pointing at the SDK

## Debug APK

A debug APK is signed with the local debug keystore and can be installed immediately.

```bash
npm ci
npm run build:app
npx cap sync android
cd android
./gradlew assembleDebug
```

The file is `android/app/build/outputs/apk/debug/app-debug.apk`.

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## Unsigned release APK

`assembleRelease` does not attach a signing config, so the output is unsigned.

```bash
npm ci
npm run build:app
npx cap sync android
cd android
./gradlew assembleRelease
```

The file is `android/app/build/outputs/apk/release/app-release-unsigned.apk`.

## Sign with apksigner

Keep the keystore outside the repo. Create one once:

```bash
keytool -genkeypair -v \
  -keystore /absolute/path/to/ballast-release.keystore \
  -alias ballast \
  -keyalg RSA -keysize 2048 -validity 10000
```

Align the unsigned APK, then sign it. `zipalign` and `apksigner` are in the SDK build-tools directory (`$ANDROID_HOME/build-tools/36.0.0/`).

```bash
export BT="$ANDROID_HOME/build-tools/36.0.0"
"$BT/zipalign" -p -f 4 \
  android/app/build/outputs/apk/release/app-release-unsigned.apk \
  app-release-aligned.apk
"$BT/apksigner" sign \
  --ks /absolute/path/to/ballast-release.keystore \
  --ks-key-alias ballast \
  --out app-release.apk \
  app-release-aligned.apk
"$BT/apksigner" verify app-release.apk
adb install -r app-release.apk
```

`apksigner` prompts for the keystore password. Do not pass the password on the command line and do not commit the keystore.

## What the app keeps

Workouts, the profile, and the open session are stored in the WebView `localStorage` for the `https://localhost` origin. That storage stays in the app's private data and is still there after a restart. Clearing the app's storage deletes it. Do not change `server.androidScheme` in `capacitor.config.ts`; a new origin would look like an empty install.

A YouTube thumbnail opens with an Android view intent, so the YouTube app handles it when that app is installed, and the browser otherwise. The page does not play inside the WebView.

The Android back button walks the in-app history. It closes Ballast only from the Train screen.
