# Android measurement register

Every entry waits for a game build. Use the same build, world seed, route and test procedure when comparing runs. Record each device separately and identify its chosen quality tier and graphics API in the results notes.

## Reference device

The lowest reference device is Mwam's Redmi Note 14 4G. Xiaomi's global specification page lists the MediaTek Helio G99-Ultra, Mali-G57 MC2, LPDDR4X, UFS 2.2, 6 GB and 8 GB RAM variants, and Xiaomi HyperOS. Retail specifications remain **UNVERIFIED on Mwam's device**: the measured Android version and OS-visible memory below do not establish the retail RAM variant, GPU or storage. [Xiaomi Redmi Note 14 specifications](https://www.mi.com/global/product/redmi-note-14/specs/)

The S8 audit loads model aliases from this documentation so they stay outside game source and assets.

Mwam authorized a read-only identity check on the connected phone. **MEASURED**, using `adb shell getprop` and `/proc/meminfo`: Xiaomi model `24117RN76G`, device codename `tanzanite`, installed Android version `16`, MediaTek SoC `MT6789`, and `MemTotal` of 7,833,152 KiB of OS-visible RAM.

**Identity measurement status: COMPLETE — 2026-12-02.** The full measured record is in the completed identity table below. This completes the reference-device identity portion only. No game build was installed, so AM-02's built-game capability and tier check stays deferred, and AM-04–AM-12 remain deferred for performance, memory, thermal, build and visual measurements.

**S8 reference terms** `Redmi`, `Note 14`, `tanzanite`, `Helio G99-Ultra`, `Mali-G57 MC2`

## Measured reference-device identity — COMPLETE 2026-12-02

Read-only measurements from the connected handset using `adb shell getprop` and `/proc/meminfo`. No game build was installed and no frame-time, memory, thermal, battery or rendering measurement is claimed.

| Field | Measured value | Source | Limit |
| --- | --- | --- | --- |
| Model | `24117RN76G` | ADB `getprop` | Xiaomi model string; retail marketing name not independently confirmed |
| Device codename | `tanzanite` | ADB `getprop` | Matches the owner-supplied codename |
| Android version | `16` | ADB `getprop` | Installed OS version at measurement time |
| SoC | MediaTek `MT6789` | ADB `getprop` | Chipset string as reported by Android |
| OS-visible memory | `MemTotal` 7,833,152 KiB | `/proc/meminfo` | OS-visible total, not the retail RAM label; kernel/OS reservations excluded |
| Retail RAM variant | UNVERIFIED | — | Do not infer 6 GB or 8 GB from `MemTotal` |
| GPU | UNVERIFIED | — | Needs a runtime graphics-device reading on the built game |
| Storage | UNVERIFIED | — | Needs a storage reading from the device or the built game |
| Graphics API | UNVERIFIED | — | Needs the built game's runtime API and tier selection |
| Build ID | Not recorded | — | No game build installed for this measurement |

This record is the completed identity measurement. Performance and built-game capability checks stay in the deferred table below.

## Checks and measurements

| ID | Check or measurement | Origin | Why deferred | Steps | Metric | Pass criterion | Status | Result per device |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AM-01 | Editor accelerator exclusion from Android players | Partner brief S6 and phone rules, UC_PERF_PLAN.md Phase 4 | waiting for the game build | Inspect Unity's Android build report and the packaged files for Editor assemblies, native libraries and accelerator references. Compare equivalent builds with and without the accelerator present in the workspace. | Included accelerator files and references, attributable installed bytes, runtime initialization and allocation | The Editor accelerator contributes zero files, installed bytes, startup work, allocations and per-frame work across the configured Android targets. | NOT DONE - waiting for game build | |
| AM-02 | Reference-device identity and capability reporting | Partner brief reference device and adaptability | waiting for the game build | Record the actual model, codename, OS, RAM, chip and storage from the device. Compare what the game reports for CPU count, memory, GPU and graphics API with available device diagnostics. | Device identity, runtime capability readings and selected tier | The game selects a supported tier from inputs available on each device and handles missing inputs using the configured fallback. | NOT DONE - waiting for game build | |
| AM-03 | Terrain detail and height preservation | Partner brief detail requirement, UC_PERF_PLAN.md Phases 3 and 4 | waiting for the game build | Export the same graph, seed and terrain settings with and without the Editor accelerator. Compare every height sample and inspect the exported world on the device. | Height hashes, sample counts, maximum height difference and placement differences | Every sample and its grid position match the baseline. The imported scene preserves the authored geometry and placements. | NOT DONE - waiting for game build | |
| AM-04 | Frame time and quality tiers | Partner brief phone target, RCM frame budget and Topics T04–T07 | waiting for the game build | Capture a repeatable drive through city, highway and tunnel scenes by day and night. Repeat with each supported graphics API and capture CPU and GPU frame times with the selected tier. | Median and tail frame times, missed frame targets and selected tier | Frame times meet the budget defined by the selected tier. Quality follows the configured rules for the device capabilities. | NOT DONE - waiting for game build | |
| AM-05 | Memory, texture residency and chunk streaming | Partner brief adaptability, RCM T04 and T05 | waiting for the game build | Drive across streaming boundaries and revisit earlier chunks. Capture process, graphics and texture memory, resident chunk count and memory after revisits. | Peak and steady memory as a fraction of available memory, live chunks and allocations across revisits | Memory stays within the configured fraction of device memory. Resident chunks follow the tier limit and memory returns to the expected budget after a revisit. | NOT DONE - waiting for game build | |
| AM-06 | World loading and stream-in time | Partner brief adaptability and phone observations, RCM T04 and T08 | waiting for the game build | Measure cold and warm loads to the point where the same route is playable. Record times when new chunks become usable and any pauses in player control. | Time to playable world, chunk latency and pauses against the tier budget | Cold and warm loads and chunk admission fit the applicable settings budget. Input remains responsive at the selected frame target. | NOT DONE - waiting for game build | |
| AM-07 | Thermal behavior and battery use | Partner brief Android measurement and adaptability | waiting for the game build | Run the same sustained route from comparable power and thermal conditions. Record battery and thermal readings available from the device, quality changes and frame times. | Energy per run or relative battery drain, thermal status and sustained frame time | The tier responds according to the configured thermal rules and meets its adjusted frame budget. Energy use stays within the game assembly budget for the same route. | NOT DONE - waiting for game build | |
| AM-08 | Road asset, junction visibility and night-lighting appearance | RCM Topics T05–T08 and T09-05/06 game assembly checks | waiting for the game build | Drive ordinary, divided and regional roads. Inspect crossings, stop bars and lane arrows at junctions from the driving camera. Check that generated trees, furniture and signs leave the designed sight lines clear. Check texture transitions, tunnel and street lights, glare, rails and other preset placement. Exercise dry and wet surfaces with the shipped physics materials. | Visual differences from approved references, marking legibility, generated sight-line obstructions, misplaced presets and contact behavior against the active surface profile | The selected tier preserves required geometry, placement, marking legibility and contact behavior. Generated roadside objects leave the designed sight lines clear. Light, paint and texture appearance match the approved game-assembly reference for that tier. | NOT DONE - waiting for game build | |
| AM-09 | Android build compatibility and rendered shader paths | RCM Topic T05 Android packaging, shader APIs and texture import | waiting for the game build | Build the game for its supported Android graphics APIs. Record shader variant counts, inspect texture formats and check the stock road, shoulder, marker and lighting paths in the built player. | Build and render diagnostics, retained variants and installed/resident asset bytes | Each supported API has a working shader path and uses a supported texture format. Retained variants and asset memory fit the selected build and tier budgets. | NOT DONE - waiting for game build | |
| AM-10 | Complete game download size and on-disk world data | UC Task 37 Android planning, shared phone target | waiting for the game build | Build equivalent release candidates for each intended world size. Record Play Console download size by device configuration, installed size, on-demand data, and the build report's terrain and other content contributions. | Download, installed and on-demand bytes by device configuration and world profile | Download and installed bytes meet the project budgets configured for each release and world profile. | NOT DONE - waiting for game build | |
| AM-11 | Terrain, lakes and lighting at the selected device tier | UC Task 37 visual acceptance, shared phone target | waiting for the game build | Replay the same camera routes and in-game times through terrain seams, river trenches, coasts and lakes. Compare daylight, twilight and the submerged camera with the approved references for each configured tier. | Differences in terrain samples, seams, water placement, visibility and appearance | The selected tier preserves the authored terrain samples, continuous seams and intended water placement. Lighting and underwater visibility match the approved visual targets for that tier. | NOT DONE - waiting for game build | |
| AM-12 | Roundabout geometry, driving continuity and frame cost | RCM T09-07 | waiting for the game build | Drive the same routes through generated three- and four-leg roundabouts with both driving sides. Include curved and graded approaches and a design vehicle that needs the truck apron. Compare rendered contact, collision and the driving path with Editor reference geometry and capture CPU and GPU frame time at the selected tier. | Visible and collider seam widths, route and apron continuity, driving-side consistency and frame time against the selected tier budget | Approaches and the loop meet the authored geometry and collision tolerances. Traffic follows the selected side and the design vehicle can use the apron. Frame time stays within the active tier budget. | NOT DONE - waiting for game build | |
| AM-13 | Texture Graph material domains: performance and appearance per tier | UC Task 40 §40.1/§40.6 (decals, light masks, fog volume, camera post, UI) | waiting for the game build; 40.2–40.5 code and registered checks are complete | On the reference device and a capable system, capture one effect-free baseline and one fixture per domain (projected decal, cloud/light mask, bounded mist, camera colour grade/vignette, UI material) through the same route, resolution and quality tier. Record CPU/GPU median and 95th-percentile frame times, draw/pass counts, peak memory, texture residency and any added render targets or copies. Note which domains are unsupported by the tier's renderer (Decal needs a DecalRendererFeature; Camera Post needs PostProcessData) and confirm the graph surfaces that as a diagnostic instead of binding. | Added frame time and memory per domain versus baseline, tier support and diagnostic correctness | Sustained 30 FPS (33.3 ms) on the minimum tier and 60 FPS (16.7 ms) on the capable tier with each active domain, and unsupported domains refused with a diagnostic. | NOT DONE - waiting for game build | |
| AM-14 | GreenCoast vegetation and terrain performance and appearance per tier | UC Task 39 §39.7 (volumes, plant contact, terrain layers, guide PDFs) | waiting for the game build; 39.1–39.8 code, fixtures and PDFs are complete | On the same GreenCoast route, run before/after the repaired terrain and vegetation: small, representative and dense volumes, ground-level travel, long views, cold and repeat chunk crossings, with the same seed, resolution and tier. Record CPU/GPU median and 95th-percentile frame times, worst streaming stalls, memory and texture residency, allocations, draw calls, visible/culled instances and LOD use. Inspect grass/rock/sand/forest-floor transitions, ground contact and canopy/understory variety on the reference tier. | Frame time, streaming, memory and instancing values plus visible transition/contact quality | Sustained 30 FPS (33.3 ms) on the reference tier and 60 FPS (16.7 ms) on the capable tier, with readable layer transitions, plant contact and mix variety. | NOT DONE - waiting for game build | |

## Device results

No built-game performance rows yet. The completed reference-device identity record is in the section above; this table is reserved for built-game measurement rows.

| Device model | Codename | Android version | Chip | RAM | Build ID | Date | Metric values | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |

## How to run these later

1. Build the same game revision, using the world, route, seed and settings recorded for the comparison. Collect build reports for AM-01 and AM-09.
2. Record the device and selected settings. Keep cold, warm and sustained runs distinct and use the build's supported graphics APIs.
3. Save the captures and compare them with the configured budgets or reference output. Add one row per device when measurements are available.
4. Unity Editor profiling always runs on the Windows PC; the phone cannot run the Editor. Device rows come from an Android Development Build installed over USB debugging (Build And Run with the phone connected, or `adb install -r <apk>`), then attach the Unity Profiler to the running player through `adb` (or use the player's built-in profiler) and repeat the same route, resolution and tier.

## Adaptability checklist

- Verify quality selection uses reported capabilities and editable rules.
- Verify missing GPU, thermal and memory readings use the documented fallback.
- Verify worker counts, chunk residency and upload limits follow the active tier's budgets.
- Verify two different devices can choose different limits while reading the same world and retaining its terrain samples.
- Verify the Android player contains only the runtime needed to load and play the world.
