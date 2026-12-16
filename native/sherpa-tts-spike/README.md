# sherpa-tts spike (offline Piper voices, NOT autolinked)

Status: **UNCOMPILED / UNVERIFIED scaffolding.** Nothing in this folder has been built or run.
The Kotlin and Swift files are skeletons written from the sherpa-onnx and Expo Modules API
sources listed at the top of each file; expect to fix compile errors on first build.

The JavaScript side (`lib/voice/`) does **not** need this module: without it
`SherpaEngine.isAvailable()` is false and `VoiceQueue` speaks everything through
`ExpoSpeechEngine` (expo-speech).

## Why it lives here and not in `modules/`

Expo autolinks everything in `modules/`. A native module whose binaries (AAR, xcframeworks)
are missing would break every Android and iOS build, including the consumer app. This
folder is not scanned by autolinking, so it is safe to keep in the repository. Promote it
only when the binaries are in place.

## Contents

| Path | What |
|---|---|
| `expo-module.config.json` | Module registration (`SherpaTtsModule`, `expo.modules.sherpatts.SherpaTtsModule`) |
| `android/build.gradle` | Gradle template (AAR via flatDir, arm64 only) |
| `android/src/main/java/expo/modules/sherpatts/SherpaTtsModule.kt` | Kotlin skeleton |
| `ios/SherpaTts.podspec` | Podspec template (vendored xcframeworks) |
| `ios/SherpaTtsModule.swift` | Swift skeleton |

## Promoting it to `modules/sherpa-tts`

1. From the repo root: `npx create-expo-module@latest --local`. Module name `sherpa-tts`,
   native module name `SherpaTts` (the JS side looks it up with
   `requireOptionalNativeModule('SherpaTts')`). This creates `modules/sherpa-tts/` with
   `android/`, `ios/`, `src/`, `expo-module.config.json`, `index.ts`
   ([docs](https://docs.expo.dev/modules/get-started/)).
2. Replace the generated native sources with the files of this folder (keep the generated
   Android namespace / iOS pod name consistent with `expo-module.config.json`). The generated
   `index.ts` is not needed: `lib/voice/SherpaEngine.ts` talks to the module directly.
3. **Android.** Download the sherpa-onnx **2.0.4** Android AAR from
   <https://github.com/k2-fsa/sherpa-onnx/releases/tag/v2.0.4> into
   `modules/sherpa-tts/android/libs/` and fix the file name in `android/build.gradle`.
   (I could not read the asset list of that release page, so the exact asset name and whether
   the AAR contains the Kotlin `com.k2fsa.sherpa.onnx` classes plus `libsherpa-onnx-jni.so`
   are unverified.)
4. **iOS.** Per the project research, official iOS binaries stop at v1.13.4, so build the
   xcframeworks yourself from the v2.0.4 source tree with `build-ios.sh` and copy them to
   `modules/sherpa-tts/ios/Frameworks/` (`sherpa-onnx.xcframework`, `onnxruntime.xcframework`).
   Copy `swift-api-examples/SherpaOnnx.swift` next to `SherpaTtsModule.swift`, then make the C
   header visible to Swift through a module map (a bridging header does not work in a
   framework target). This is the riskiest step.
5. Do not commit the binaries without a plan (size, Git LFS or a fetch script).
6. `npx expo install expo-audio expo-file-system expo-crypto` (none of the three is a
   dependency of the app today; `lib/voice` loads them lazily).
7. Rebuild the native apps (`npx expo prebuild` if there are no native folders, then
   `expo run:android` / `run:ios` or an EAS dev build). Run `npx pod-install` after changing
   the module or `expo-module.config.json`.

## Voice assets (not produced yet)

`SherpaEngine` only speaks a closed vocabulary. Per voice you need:

- the model: one `.onnx` file, downloaded through `ModelManager` (catalog `url` + `sha256`,
  currently `null`: nothing is hosted yet);
- `tokens.txt` and `lexicon.txt`, small text files that must ship with the app (or be hosted
  next to the model and downloaded the same way). `lexicon.txt` is `word phoneme ...` per line
  (assumed format), produced offline at build time for the navigation phrases (for example with
  espeak-ng on a developer machine). The build pipeline for them does not exist yet.
- `installedToVoiceFiles(...)` in `SherpaEngine.ts` maps installed models and these sidecar
  files to `SherpaVoiceFiles`.

Upstream voices and licenses are described in `lib/voice/catalog.ts` (only
`fr_FR-mls-medium`, `en_US-kathleen-medium`, `en_US-hifi_tts_92-medium`). Show
`licensesNotice()` in the app for the CC BY attributions.

## JS contract (single source of truth: `lib/voice/SherpaEngine.ts`)

Module name `SherpaTts`. Constant `contractVersion: number` (must equal
`SHERPA_TTS_CONTRACT_VERSION`, currently `1`, otherwise the engine reports itself unavailable).
All paths are plain filesystem paths, no `file://`.

```ts
loadVoice(req: {
  voiceId: string; modelPath: string; tokensPath: string; lexiconPath: string;
  numThreads?: number; noiseScale?: number; noiseScaleW?: number; lengthScale?: number;
}): Promise<{ sampleRate: number; numSpeakers: number; vocabulary: string[] }>
  // vocabulary = first column of every lexicon line. Replaces any loaded voice.
unloadVoice(): Promise<void>
synthesizeToFile(req: {
  text: string; outputPath: string; speakerId: number; speed: number;   // speed 1 = normal
}): Promise<{ path: string; sampleRate: number; durationMs: number }>
  // 16-bit PCM mono WAV. Runs off the main thread. Rejects ERR_CANCELLED after cancel().
cancel(): Promise<void>   // aborts the synthesis in progress; no-op when idle
```

Error codes (`error.code`): `ERR_MODEL_LOAD`, `ERR_NO_VOICE_LOADED`, `ERR_SYNTHESIS`,
`ERR_CANCELLED`, `ERR_IO`.

## Wiring (once the module exists)

```ts
const sherpa = new SherpaEngine({ listVoices: async () => installedToVoiceFiles(manager.list(), sidecars) });
const queue = new VoiceQueue({
  primary: sherpa,                    // closed vocabulary, offline
  fallback: new ExpoSpeechEngine(),   // street names, digits, anything out of vocabulary
  onEngineError: (e) => { if (!e.expected) reportToCrashlytics(e); },
});
```

## What the device spike must measure

- model load time and memory (63-77 MB fp32 `.onnx` upstream, int8 may be smaller);
- synthesis latency per phrase and the effect of the WAV clip cache;
- whether `interruptionMode: 'duckOthers'` really ducks music on iOS and Android, and un-ducks
  after the clip (`keepAudioSessionActive` is left at its default `false`);
- background / locked-screen playback: expo-audio docs say `shouldPlayInBackground` needs the
  `audio` background mode (config plugin `enableBackgroundPlayback`), and on Android
  `setActiveForLockScreen` is needed or playback may stop after about 3 minutes;
- that `didJustFinish` fires reliably for short WAV files;
- how the native frontend tokenises `l'avenue` and `tout-droit` (`isInVocabulary` is strict by
  default; `allowCompounds` is only safe once this is known);
- the MLS French voice has 125 speakers: pick `speakerId` by ear (catalog value is `null`);
- the MODEL_CARDs of `kathleen-medium` and `hifi_tts_92-medium` say "Requires Piper 1.5 or higher":
  check the ONNX exports run in sherpa-onnx 2.0.4;
- whether the AAR / xcframework sizes are acceptable for the store builds.
