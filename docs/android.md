# Koto Holo for Android

The app uses a Tauri 2 Rust host and a bundled React shell. Its group and settlement screens share the web app's code and existing Supabase data. The Android bridge opens Clerk's hosted authentication in a browser session, opens installed UPI apps, shares group invitations, and writes receipt and QR PNGs to **Downloads/Koto Holo**. The receipt preview uses Android's haptic feedback when printing starts.

## Sign-in setup

In the existing Koto Holo Clerk project, enable the **Native API** under **Native applications** and register the Android package `app.kotoholo.mobile`. Use the SDK's hosted-auth callback `clerk://app.kotoholo.mobile.callback` if the instance requires a redirect allowlist. Leave the existing Clerk and Supabase integration enabled. The Android build reads the same public Clerk key from `config.js` as the website.

The current public key belongs to a Clerk development instance. Before commercial distribution, configure a Clerk production instance and its corresponding Supabase integration, and sign an Android release with your own upload key. The debug APK is for sideloading and local tests.

[Clerk hosted authentication](https://clerk.com/docs/android/guides/account-portal/hosted-auth)

## Build an ARM64 APK

1. Install a JDK (21 works), Android SDK Platform 36, Platform-Tools, Build-Tools and NDK 28.2.13676358. Point `JAVA_HOME`, `ANDROID_HOME`, and `NDK_HOME` to those installations. Use the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/#android) for your host OS.
2. Install Node 22 or newer and a working Rust host toolchain. On Windows, that means MSVC with Visual C++ Build Tools, or the GNU toolchain with MinGW-w64's `bin` on the path.
3. Run:

```sh
npm ci
rustup target add aarch64-linux-android
npm run android:apk
```

The customized Android Studio project is already in `src-tauri/gen/android`. Open it there to inspect the manifest or build settings. Tauri puts APKs under `src-tauri/gen/android/app/build/outputs/apk`. Use `adb install -r <apk>` with an Android 10 or newer ARM64 phone connected over USB. Completing Clerk sign-in and opening payment apps require a configured Clerk instance, a connected device, and internet access.

New invites use `https://kotoholo.vercel.app/join/<token>`. Android App Links open them in Koto Holo on devices where link handling is enabled. If an invite opens in a browser, including older `/#/t/` links, tap **Open in Koto Holo app**. The website's `.well-known/assetlinks.json` lists the certificate fingerprint for the current APK. Update that list when distributing an APK signed by a different certificate.

The app passes payment details to the selected UPI app for the user to review and authorize.
