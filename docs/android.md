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

## Mandatory Android updates

Version 1.0.2 is the first APK with the update screen. Earlier installations need one manual upgrade. Apply migrations/007_android_policy.sql once on existing databases. The app checks the minimum code before launching, when returning to the foreground, when connectivity returns, and every five minutes while visible. A failed initial check blocks startup until retry. A failure during an approved session leaves it running until the next successful check. This is a client feature and does not secure the API against modified clients.

Version 1.0.3 adds the in-app downloader for sideloaded builds. Version 1.0.2 still opens the release page. Add the new version and its notes to releaseNotes in mobile/main.jsx before building. The notes are packaged in the APK and shown once after a confirmed upgrade. Fresh installations, failed downloads, cancelled installations and ordinary launches skip them.

For each mandatory release, build with a higher Android version code and the same signing certificate. Verify the APK installs over the previous version. Name the download asset exactly Koto-Holo.apk. Publish it as the latest stable release at https://github.com/Ritabrata777/koto-holo-app/releases/latest and verify the download while signed out. Only then change minimum_code in the single hs_android_policy row in Supabase. Use the versionCode in Android output-metadata.json. For example, after publishing version 1.0.3 with code 1000003, run in SQL Editor

```sql
update public.hs_android_policy set minimum_code = 1000003 where singleton returning minimum_code;
```

To undo the block for 1.0.2, set the value back to 1000002 and tap Check again. Changing the minimum does not downgrade any installed APK. Android asks the user to confirm installation.


The updater downloads the public Koto-Holo.apk asset to private cache, checks the application ID, installed signer, increasing version and required minimum, then hands a read-only URI to Android. If Android requests permission to install from this source, return to the app and tap Install update again. This flow is for direct APK distribution. A store build needs its own update integration.

Run npm run build:android-ui and node scripts/check-android-update.mjs with Playwright Chromium installed for the simulated UI checks. On a test phone verify a fresh install, an upgrade over the previous build, cancellation and reopening after installation. Test a mandatory release against a staging minimum before raising the live minimum.
