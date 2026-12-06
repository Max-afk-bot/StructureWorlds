# StructureWorld

An Android utility for exploring saved Minecraft Bedrock worlds, selecting builds,
and exporting block-only `.mcstructure` files. The web engine can also run in a
desktop browser; Android storage access and advertising require the Android app.

Developed by Manish (Max). Current application version: **1.0.1**.

## What it does

- Imports a `.mcworld` backup or world folder and reads saved LevelDB terrain.
- Loads and meshes saved chunks progressively, without generating missing terrain.
- Provides a movable, resizable structure selection and saved-structure previews.
- Preserves block identifiers, states and secondary fluid layers during export.
- Saves structures locally and, on Android, to Downloads.
- Includes tutorial videos, settings, privacy controls and third-party notices.
- Offers optional Shizuku access to Minecraft's restricted Android world folder.

Rendering uses original 32×32 artwork and model families. It is an approximation
of Minecraft's appearance; custom resource-pack models are not imported. The
block catalog is pinned to Bedrock Samples **1.26.60.5**. This is a saved-world
editor, with no mob simulation, inventories or working redstone circuits.
Chest contents, sign text and entities are not exported. Selections containing
missing or unreadable terrain are rejected. Use a saved copy of a world.

## Repository layout

```text
Application/
  android/       Native Java host, resources, Gradle build and native tests
    branding/    App icon artwork and 512×512 store icon
    gradle/      Wrapper and dependency verification metadata
    libs/        Required vendored Shizuku runtime JARs
  engine/        Three.js renderer, import/export logic, UI and web tests
    public/      UI assets, fonts and third-party licence files
    scripts/     Third-party notice collection
docs/            Public website, privacy policy and terms for GitHub Pages
```

SDKs, caches, dependencies installed by npm, compiled web bundles, APKs, signing
keys, local notes and test-world backups are deliberately excluded. Android web
assets are regenerated from the engine during the APK build. Dependency locks,
the Gradle wrapper and licence notices are included.

## Run the web app

Use Node.js 22 and npm. From the repository root:

```bash
cd Application/engine
npm ci
npm run dev -- --host 127.0.0.1 --port 9999 --strictPort
```

Open `http://localhost:9999/`. For the block-art preview, open
`http://localhost:9999/block-lab.html`. A production web bundle is created with
`npm run build` in `Application/engine/dist/`.

The browser uses its own local storage. It cannot use Shizuku, Android Downloads
integration or the native advertising SDK.

## Build Android

The existing build expects:

- A full JDK 17, with `JAVA_HOME` pointing to it.
- Node.js 22, npm and Python 3 on `PATH`; run `npm ci` in the engine first.
- Android SDK at `Application/android-sdk/`, including platform 35 and Build
  Tools **35.0.0** and **34.0.0**. Packaging uses 35.0.0; the explicit alignment
  and signing steps use 34.0.0.
- Network access for the Gradle distribution and locked Android dependencies
  on the first build.

The project uses Gradle **8.13**, Android Gradle Plugin **8.13.2**, minimum API
**26**, compile API **35** and target API **34**. These are the current project
targets, not a claim that every store's submission requirements are met.

To create an unsigned release candidate:

```bash
cd Application/android
./build.sh release
```

Output: `Application/android/StructureWorld-release-unsigned.apk`. It needs
signing before installation or submission. `sign-release.sh` uses the existing
local release key and asks for its password privately. Signing keys and passwords
are never part of the repository. Keep your existing key and its backup safe;
do not create a replacement for an already published application.

`./build.sh debug` requires a local `Application/android/debug.keystore`, which
is also excluded. It produces `StructureWorld-debug.apk` and uses Google's demo
ad units. Release builds use the production IDs configured in `build.gradle`.
AdMob identifiers are public configuration, not signing credentials.

The APK build recreates `Application/android/assets/www/` from the web bundle.
The optional local JDK pointer and all build caches remain outside version control.

## Checks

From `Application/engine`:

```bash
npm test
npm run build
```

The Node tests cover import/export, malformed database inputs, model generation,
native-channel restrictions, advertising state and coins. Browser checks in
`tests/*-browser.mjs` and `tests/*-smoke.mjs` require a running local app and a
Chromium executable; inspect each check's setup before running it.

After building both APK modes, `python3 tests/android-release-check.py` checks
packaging, native safety rules, SDK configuration and signing state. Its Android
toolchain must be set up locally. Device-only behavior such as Shizuku access,
real SDK ads and consent screens still needs Android testing. Actual Minecraft
round trips and performance on low-memory phones need separate validation.

Third-party notices are available offline in Settings. If dependencies change,
run `python3 scripts/collect-third-party-notices.py` with the npm dependencies and
resolved Android runtime cache available, then review the updated notices and
runtime inventory.

## Advertising and coins

The app requires a self-reported age of 13 or above. It keeps an age group locally,
rather than the entered age. Teen advertising retains restricted treatment;
Google's consent and privacy controls apply where required.

The local wallet starts with 10 coins; a new structure export costs 5. The coin
action grants a base 10 coins and attempts an explicitly requested rewarded ad;
the SDK earned event grants another 10. Unavailable, cancelled or incomplete ads
do not grant the earned portion. There are no real-money coin purchases yet.
Wallets are local and are not account-synced or tamper-proof.

Native banners use reserved menu and export-result areas. Advertising does not
delay saving a structure. Before publication, finish AdMob privacy-message and
reward settings, store declarations, release signing and hardware testing.

## Public website

The public pages are [Home](docs/index.html), [Privacy](docs/privacy.html) and
[Terms](docs/terms.html). For GitHub Pages branch hosting, select **main /docs**
in the repository's Pages settings. Deployment is a separate step; copying this
source does not publish the website. GitHub Pages serves these static pages,
not an APK installation or the unbuilt web engine.

## Rights and third-party components

All rights reserved for StructureWorld's original code and artwork. This
repository does not grant an open-source licence. Third-party components retain
their own licences; see `Application/engine/src/legal/third-party-notices.txt`
and `Application/engine/public/licenses/`.

**NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG
OR MICROSOFT.** Minecraft is a trademark of Mojang / Microsoft.
