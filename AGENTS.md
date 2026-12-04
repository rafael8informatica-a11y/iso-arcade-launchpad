<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- The UI talks to the PS2 core only through `src/lib/emulator.ts`: in the APK it calls the Capacitor plugin `Ps2Core` (Ps2CorePlugin.java), in the browser a demo stub, so screens never touch native code.
- The native core is the official ARMSX2 release APK, pinned by version + SHA-256 in `scripts/fetch-armsx2-core.sh` and downloaded at APK build time (never committed); `kr.co.iefriends.pcsx2.NativeApp`, `com.armsx2.BiosInfo` and `org.libsdl.app.*` keep ARMSX2's exact names because the .so binds to them, so check new natives against the pinned version's exports.
- Game list and settings persist in localStorage via `src/lib/library.ts`; ISO/BIOS files live only in memory per session because browsers can't reliably keep multi-GB files.
- Folder discovery uses persisted Android SAF tree grants and background metadata-only traversal through the emulator bridge; never copy game images or request all-files access, to keep storage and memory usage low.
- Performance presets live in a browser-safe module and analog input is coalesced per animation frame with immediate neutral release, to reduce bridge traffic without delaying releases.
- Offline mode uses vite-plugin-pwa (generateSW, client environment only, sw.js written to dist/client); the only registrar is src/lib/pwa.ts, which refuses dev, iframes and Lovable preview hosts so the editor preview never gets a stale cache.
- Fonts are self-hosted via @fontsource (latin subsets) so the app renders offline.
- Android APK uses Capacitor (`capacitor.config.ts`, `android/`, webDir `dist/client`); `CAPACITOR_BUILD=1 vite build` switches TanStack Start to SPA mode (static index.html) and drops the service worker, and `.github/workflows/android-apk.yml` builds the debug APK on GitHub because the user has no Android Studio. Normal web builds stay SSR.
- Per-game overrides (renderer, internal resolution 1x–3x, aspect, EE cycle rate, frame skip) live in `src/lib/library.ts` under `nebula2.gameOverrides`; `getGameSettings(gameId)` merges them over the global settings and is what the player passes to `emulator.boot`. Only valid values are kept when loading from localStorage.
- Boot failures reach the UI through `BootOptions.onError` (and the rejected `boot` promise); `src/lib/diagnostics.ts` turns the raw core message into a probable cause plus quick actions, shown by `BootDiagnostic` instead of a black screen.
- Physical gamepads use the standard Gamepad API: `src/lib/gamepad.ts` (mapping, radial deadzone 5–30%, edge-triggered loop) and `src/hooks/use-gamepad.ts`; the loop only sends changes so it never overrides the on-screen pad while the gamepad is idle. Connect/disconnect toasts come from `GamepadWatcher` in `__root.tsx`.
- Image/performance options beyond resolution (blending, texture preloading, anisotropy, FXAA, CAS sharpening, colour boost) are written by `applyImageSettings` in `Ps2CorePlugin.java` using PCSX2 INI key names under `EmuCore/GS`; `"core"` writes PCSX2's default value (the INI keeps the last value, so skipping the write would leave an earlier choice in place). They were not verified against ARMSX2 2.9.5 offline: confirm on a device. Shared labels live in `src/lib/options.ts`; per-game overrides can set all of them.
- Profiles (`performancePatch`) include a "Realista 4K" one (6x). The library page suggests a profile from `navigator.hardwareConcurrency`/`deviceMemory` once (`ProfileSuggestion`); the player offers a lighter per-game setting after sustained low FPS (`createLowFpsDetector`, `suggestLighter`).
- Save states: slots 1–9 manual, 10 = auto. `src/lib/saves.ts` only records when each slot was written (localStorage); the files live in the core. Auto-save runs on exit, when the app goes to the background, and on an optional timer; "continue where I left off" loads slot 10 after the first rendered frame.
- On-screen pad layout: five blocks (`PAD_GROUPS` in `src/lib/pad-layout.ts`), each with an x/y offset (vw/vh) and its own scale on top of the global pad scale, stored in `settings.padLayout`. The pause menu's "Editar controles na tela" edits a draft in the player and only saves on "Concluir". `VirtualPad` sends nothing to the core while `editing`.
- Physical gamepad remapping: `settings.gamepadMap` holds only the buttons the user changed (physical index → PS2 button). `assignButton` swaps with whichever physical button held that function; `listenForButtonPress` powers the "Trocar" flow in `GamepadMapDialog`.
- Power/thermal: `applyPerformanceMode` in `Ps2CorePlugin.java` sets Android's sustained-performance mode and an optional 60 Hz preferred refresh rate when a game boots, and `hideSurface` resets both. `deviceInfo` (exposed as `getNativeDeviceInfo()`, null on the web or on an older APK) returns exact RAM, cores, thermal status and battery-saver state. The player uses it for the heat warning (`isOverheating`) and the battery-saver notice; the profile suggestion prefers it over the WebView estimate. The player also pauses when the app goes to the background (`pauseInBackground`).
- Compatible mode: the "Compatível" profile and `COMPAT_OVERRIDE` (per game) turn speedhacks, MTVU, fast CDVD and duplicate-frame skipping off and use high blending. Per-game overrides can also set those four flags, texture filter, half-pixel offset and `gameFixes` (PCSX2 game-fix hacks, written by `applyGameFixes` under `EmuCore/Gamefixes`; an empty per-game list means "no fixes"). A boot failure with no clear cause offers "Tentar em modo compatível" (`COMPAT` in `diagnostics.ts`).

