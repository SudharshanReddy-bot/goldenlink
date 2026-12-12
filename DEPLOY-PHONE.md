# Put GoldenLink on your phone (fastest path)

The app is already a Progressive Web App (manifest + icons + service worker),
so Android/iOS can install it like a normal app **without building an APK**.

## Option A: install as an app (about 2 minutes, recommended)

1. Unzip `GoldenLink-webapp.zip` on your PC.
2. Open <https://app.netlify.com/drop> and drag the unzipped folder onto the page
   (free, no card; any static host works: GitHub Pages, Vercel, Firebase Hosting...).
3. Copy the `https://....netlify.app` link it gives you.
4. Open that link on your phone:
   - **Android (Chrome):** menu (three dots) -> **Install app** (or "Add to Home screen").
   - **iPhone (Safari):** Share -> **Add to Home Screen**.
5. Launch **GoldenLink** from the home-screen icon: it opens full screen, like a
   native app, and works offline after the first load.

Why HTTPS matters: browsers only allow app install and motion-sensor access on
`https://` (or `localhost`). The plain `http://` LAN test server is fine for
looking at the UI, but the crash sensor stays blocked there on Android.

## Option B: test on your PC's Wi-Fi right now

1. Double-click `tools/phone-test-server.bat` (keep the window open).
2. Scan `phone-test-qr.png` with the phone camera, or open `phone-qr.html`
   and scan the QR shown there.

This is the quickest way to click through the screens on your phone. Motion
sensors and PWA install may be unavailable over plain HTTP.

## Option C: install the APK (already built)

**`dist/GoldenLink.apk`** is a signed debug APK (3.9 MB) for sideloading:

1. Send it to your phone (USB cable, Google Drive, or WhatsApp as a document).
2. Tap the file. Android will ask to allow installs from that app:
   **Settings → Install unknown apps → Allow**.
3. Open **GoldenLink** from the app drawer.

Details: package `app.goldenlink.demo`, minSdk 22, targetSdk 34, debug-signed
(so it cannot update over a Play Store build). Inside the APK the app runs from
`https://localhost`, which Android treats as a secure context - motion sensors
and geolocation work without hosting it.

Rebuild it any time from the project root with:

```powershell
powershell -ExecutionPolicy Bypass -File tools/build_apk.ps1
```

The script regenerates the slim web bundle, syncs the Android project, runs
Gradle and publishes `dist/GoldenLink.apk`. The toolchain used on this PC lives
in `%LOCALAPPDATA%\GoldenLinkBuild` (Node, JDK 17, Android SDK 34). See
`android-app/README.md` for the manual steps.
