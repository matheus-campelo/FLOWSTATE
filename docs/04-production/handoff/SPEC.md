# FLOWSTATE — Technical & Production Specification (`SPEC.md`)

**Status:** Baseline Architecture & Execution Spec (M0 Closure → M4 Soft-Launch Ready)  
**Target Workspace:** `c:\Users\mathe\Desktop\FLOWSTATE-main\FLOWSTATE`  
**Target Platforms:** iOS & Android via Capacitor (`com.flowstate.runner`), Web/QA preview via Vite + Three.js (`r188`)  
**Verified Pre-Edit Baseline (`BASELINE.md`, 2026-12-31, Node `v22.13.1`, npm `11.6.4`):**
- `typecheck`, `lint`, `vitest` (17 files / 94 tests), `vite build`, and `budget` (`1.943 MB`, 12 files) all pass on `HEAD 1fc768d`.
- `visual-qa.mjs` (SwiftShader): `87 DC`, `56,448 tris`, `coldStart 1841.8 ms`, `0` console/runtime errors (`high` checkpoint peak: `113 DC`, `74,084 tris` at `08-duelo.png`).
- `visual-qa.mjs --timing --native-gl` (Chrome `159` host GPU): `high` `27.8 ms` p95 (`114 DC`, `75,320 tris` — **over `16.7 ms` budget!**), `medium` `13.9 ms` p95 (`112 DC`), `low` `7.2 ms` p95 (`103 DC`), `minimal` `7.2 ms` p95 (`46 DC`).

**Non-Negotiable Constraints (`ORIGINAL_REQUEST.md`, `AGENTS.md`, `ROADMAP.md`, `barra-de-qualidade.md`):**
1. **Sequential Execution with Hard Gates:** M0 (`Voo da Arara` 4 → ≥ 8.0/10) → M1 (Skate + `Parkour→Skate` QTE) → M2 (Surf + Snowboard + 4-zone loop) → M3 (Meta-game, fair monetization, analytics, remote config) → M4 (Capacitor iOS/Android, consent/privacy, ASO, docs). Never build a new milestone on superseded legacy `WorldRenderer`/`GameApp` 3-lane greybox code.
2. **Quality Bar, Anti-Inflation & Hardware Separation:** 4 independent sub-scores (`Gameplay/Dinamismo/Manobras`, `Identidade/Densidade/Arte`, `Hitboxes/Controles`, `Engenharia/Performance`), bottleneck formula `Final <= min(s1, s2, s3, s4) + 1.0`, CI green = `0` bonus points, Hard Caps: `<= 3.0` greybox, `<= 4.5` current Voo da Arara baseline, `<= 5.0` "Subway Surfers Syndrome" (passive dodging in straight corridor with rigid camera and no chainable maneuvers). Independent reviewer audit required for `>= 8.0`. Per `barra-de-qualidade.md` Rule 4, headless Chrome (`--native-gl` desktop GPU / SwiftShader) is a proxy diagnostic only — **never** extrapolated as mobile GPU `>= 7.0`; physical Galaxy A54 / iPhone 12 GPU (`p95 <= 16.7 ms`, thermal soak) + 5-tester human gate remain explicitly declared as physical-device gates.
3. **Mobile Performance Contract (`mobile-performance.md`):** 60 fps sustained on Galaxy A54 / iPhone 12 (`p95 <= 16.7 ms`, thermal budget `<= 11 ms/frame`), `drawCalls <= 150` (including shadow + bloom passes), `triangles <= 600,000` ceiling (`<= 100,000` thermal target), bundle `<= 150 MB` (`<= 100 MB` target, CI warn `> 130 MB`, fail `> 160 MB`), cold start `<= 5 s`, **zero per-frame heap allocations in hot simulation/render loops**, object pooling for all entities/VFX.
4. **ADR 0001 Engine-Agnostic Boundary (`eslint.config.js`):** `src/core/`, `src/track/`, `src/modes/`, `src/meta/`, `src/monetization/`, `src/analytics/` MUST NOT import `three`, `three/*`, or `@capacitor/*`. Fixed timestep `dt = 1/60` (`FIXED_TIMESTEP_SEC`), all time windows in `dt` seconds.
5. **Fair Monetization & Privacy (`AGENTS.md`, `04-economy-and-liveops.md`):** Zero pay-to-win; rewarded ads opt-in (`<= 2 s` preload/timeout guard); interstitials **blocked D0–D2** and **permanently disabled after any IAP**; `starter_pack` blocked in first minute and until first goal completed; surprise/pity chests **never sold for real money**; GDPR/LGPD/ATT consent built in; external provider keys optional with functional local fallbacks.
6. **Documentation & Changelog:** Update `changelog.md` (currently missing at repo root — must be created and updated with goal, problems faced, and fixes) plus `docs/01-gdd/modalities/*.md`, `docs/03-architecture/system-architecture.md`, `docs/04-production/*`, `docs/DEPENDENCIES.md`, and `ROADMAP.md` in the same change set.

---

## 1. Current State Audit (R1)

### 1.1 Dual-Engine Split on `main` (Active `Arara` vs Legacy `Classic`)
`game/src/main.ts` currently branches at startup:
- **Default (`playArara`):** Active M0 "Voo da Arara" continuous-steering engine (`Nota 4/10` per `barra-de-qualidade.md`).
- **Legacy (`?classic=1` → `GameApp`):** Original M0 3-lane discrete greybox (`Nota 2/10`), retained only for comparison (`ADR 0002`).

#### Complete File Inventory (`game/` & `docs/` on `main`)

| Layer | Active (`Arara` — M0 Base) | Legacy / Shared (`Classic` / Core Contracts) | Status / Action |
|---|---|---|---|
| Entry | `game/index.html`, `game/src/main.ts` | `main.ts` imports `GameApp` lazily on `?classic=1` | Unify on Arara/FLOWSTATE engine; retire/archive `WorldRenderer` 3-lane greybox before M1 |
| Core (`ENGINE_AGNOSTIC_DIRS`) | `src/core/arara-input.ts`, `src/core/fixed-loop.ts`, `src/core/difficulty-curve.ts`, `src/core/contracts.ts` | `src/core/hfsm.ts`, `src/core/input-buffer.ts`, `src/core/blackboard.ts`, `src/core/floating-origin.ts`, `src/core/event-bus.ts`, `src/core/index.ts` | `contracts.ts` (1,196 lines) already defines rich interfaces for all 4 zones, EventBus, Ads, IAP, Analytics, RemoteConfig, Backend, Audio. `AraraRace` currently bypasses `hfsm.ts`, `input-buffer.ts`, `floating-origin.ts`, `event-bus.ts`. Must converge onto shared zero-GC core! |
| Modes | `src/modes/parkour/arara-course.ts`, `src/modes/parkour/arara-race.ts`, `src/modes/parkour/parkour-profile.ts` | `src/modes/parkour/parkour-chunks.ts`, `src/modes/parkour/index.ts` | `arara-course.ts` hardcodes 16 variants of a 360 m loop; lacks Skate/Surf/Snowboard (`modes/skate/`, `modes/surf/`, `modes/snowboard/` do not exist yet). |
| Track / Solvability | `courseAt(seed, lap)` in `arara-course.ts` | `src/track/chunk-streamer.ts`, `src/track/solvability.ts`, `src/track/solvability-simulator.ts`, `src/track/object-pool.ts`, `src/track/index.ts` | `solvability-simulator.ts` tests 10k 3-lane chunks for `PARKOUR_CHUNKS`; `arara-race.test.ts` tests 10k continuous laps. Must extend continuous solvability + 4-zone simulator. |
| Character | `src/character/arara-athlete.ts` | `src/character/runner-avatar.ts`, `src/character/index.ts` | `AraraAthlete` (319 lines) has 2 visual joint defects; lacks boards/vehicles (`skate`, `surfboard`, `snowboard`) and parkour trick/acrobatic poses. |
| Render | `src/render/arara-scene.ts`, `arara-city.ts`, `arara-roofs.ts`, `arara-mesh.ts`, `race-pipeline.ts`, `surface-maps.ts`, `perf-monitor.ts`, `quality-presets.ts` | `src/render/world-renderer.ts`, `camera-rig.ts`, `toon-material.ts`, `outline-pass.ts`, `src/render/index.ts` | `RacePipeline` (IBL `env_rio.hdr`, PCF shadows, HalfFloat MSAA 4x/SMAA + mipmap bloom, ACES) is shared. `AraraScene` uses `MeshStandardMaterial` + `SurfaceMaps`; lacks dynamic speed lines, ink/energy trails, hit-stop camera framing, dynamic city events, and biome switching. |
| Audio | `src/audio/sfx-synth.ts`, `src/audio/index.ts` | Same | WebAudio synth supports 24-voice cap and 21 `SfxId`s including `transition_*`, `grind_loop`, `trick`, `rank_up`, `on_beat`; missing `IAudioStemSource` 126 BPM vertical stem music engine! |
| Platform | `src/platform/mobile-platform.ts`, `src/platform/index.ts` | Same | Implements `CapacitorHapticsProvider` + `initMobilePlatform` (orientation lock, StatusBar, SplashScreen, `appStateChange`). Missing `Ads`, `IAP`, `Analytics`, `RemoteConfig`, `Backend`, `Consent` adapters! |
| UI | `src/ui/arara-game.ts`, `src/ui/arara-view.ts`, `src/ui/arara.css` | `src/ui/game-app.ts`, `src/ui/hud.ts`, `src/ui/hud-state.ts`, `src/ui/styles.css`, `src/ui/index.ts` | `arara-game.ts` has minimal HUD (place, meters, speed, hint, flash). Missing combo chain bar + cash-in popup, Style Rank (`D..S+`), QTE diegetic prompts, meta/shop/missions/perks/consent screens. |
| Meta / Monetization / Analytics | **None** | **None** | Directories `src/meta/`, `src/monetization/`, `src/analytics/` do not exist yet (declared in `eslint.config.js`). |
| Tests | `arara-race.test.ts`, `fixed-loop.test.ts`, `difficulty-curve.test.ts`, `event-bus.test.ts`, `floating-origin.test.ts`, `hfsm.test.ts`, `input-buffer.test.ts`, `smoke.test.ts`, `runner-avatar.test.ts`, `sfx-synth.test.ts`, `mobile-platform.test.ts`, `perf-monitor.test.ts`, `quality-presets.test.ts`, `race-pipeline.test.ts`, `track.test.ts`, `solvability-simulator.test.ts`, `ui.test.ts` | — | 17 test files / 94 tests all pass (`BASELINE.md`). `ui.test.ts`, `runner-avatar.test.ts`, `track.test.ts`, and `solvability-simulator.test.ts` (`test:solvability` in `ci.yml`) depend on legacy `PARKOUR_CHUNKS`/`RunnerAvatar`/`hud-state.ts`; must be cleanly migrated when retiring legacy `WorldRenderer`/`GameApp`. |
| Public & Raw Assets | `game/public/arara/{env_baia.webp,env_mural.webp,env_rio.hdr,ui_capa.webp,ui_icon.svg,ui_veloz.woff}`, `raw-assets/arara/{env_baia.png,env_mural.png,ui_capa.png,ui_veloz.py}` | — | All local, self-contained. |
| Scripts | `game/scripts/{visual-qa.mjs,verify-bundle-budget.mjs,bake-sky.mjs,standalone.mjs}` | — | `visual-qa.mjs` uses native Node 22 CDP (`http` + `WebSocket`) — no npm Playwright dependency. |
| Native | `game/android/` (Gradle 8.14.3, `compileSdk/targetSdk 36`, `minSdk 24`, `com.flowstate.runner`), `game/ios/` (CapApp-SPM 8.7.2, `Info.plist`, portrait locked on iPhone) | — | Configured for base Capacitor plugins only; missing AdMob/IAP/ATT/privacy keys/icons/splash updates for M4. |
| Docs | `README.md`, `ROADMAP.md`, `AGENTS.md`, `docs/01-gdd/*`, `docs/02-art-and-audio/*`, `docs/03-architecture/*`, `docs/04-production/*`, `docs/DEPENDENCIES.md` | — | `changelog.md` does **not** exist yet. |

### 1.2 Exact Gameplay, Hitbox, Control & Asset Defects on `main`

#### A. The 7 Player-Unfavorable Hitbox & Collision Bugs (`arara-race.ts` & `arara-course.ts`)
1. **Inflated lethal box (`+27 cm` lateral, `+25 cm` longitudinal):** `arara-race.ts:219-224, 240` sets `halfDepth = h.depth / 2 + 0.25` and `overlap = Math.min(x - h.left, h.right - x) + 0.27`, then checks `stumble` as `< 0.18` *on the already-inflated value*. Result: `8 cm` outside a `hurdle` visual edge (`overlap = 0.19 >= 0.18`) causes instant death in mid-air before visual contact.
2. **Circular vs rectangular `tank` mismatch:** `arara-race.ts:221-223, 240` tests circular collision (`Math.hypot`) using `radius = (h.right - h.left)/2` (ignoring `h.depth`), while stumble uses rectangular `Math.min(x - left, right - x) + 0.27 < 0.18`. Grazing a curved shoulder kills instead of stumbling, and `arara-roofs.ts:141` protrudes the front sign `0.11 m` outside the cylinder.
3. **Zeroed vertical margin (`0.5 cm`) on `hurdle`:** `arara-roofs.ts:156-157` renders top at `1.045 m`; `arara-race.ts:227` checks `clearance > 1.05` (`0.005 m` margin). Shoe-tip grazes kill instead of vaulting/stumbling.
4. **1-frame wall-run entry gate & blind narrow exit:** `arara-race.ts:167` requires `before < 64 && s >= 64 && this.x >= 3.05 && this.y > 0.8` on a `32 m` mural (`s = 54..86`), rejecting entries at `s = 65` or `x = 2.95`. In wall-run (`131, 136`), `input.target < 2.4` before swipe-up ejects downward (`vy = -7, bonus = -1`); clean exit requires jumping inside `s in [77, 83.5]` (`0.27 s` at `24 m/s`) with no visual target marker on the mural, and fixed `vx = -4` can fling past the bridge (`x < 2.03`), losing the bonus.
5. **Over-eager passive `vault` (`1.85 m` early, `23 cm` wide):** `arara-race.ts:177-182, 220, 223` triggers at `dz >= -2.65` on `depth = 1.6` (front edge at `-0.80`) and `|x| < 1.67` (`23 cm` outside), locking a fixed `0.44 s` arc (`10.56 m` at `24 m/s`), ignoring `this.floor`, and blocking jump/slide cancellation.
6. **`pipe` kills `25 cm` early while posts and top `16 cm` are ghosted:** `arara-race.ts:219-227, 236-245` shares mesh between `pipe` (lethal) and `awning` (stumble), triggers `pipe` death at `dz = -0.95 m` (`25 cm` before visual `depth = 1.4`), lets players slide through solid side posts (`x = l`, `x = r`), and lets jumps pass through the top `16 cm` (`clearance > 2.1` vs visual top `2.235 m`).
7. **Adjacent floor `±0.12 m` overlap + hard lateral stop:** `arara-course.ts:96` expands roof bounds by `±0.12 m`, overlapping `market` (`right = 1.45`) and `ramp` (`left = 1.45`) across `[1.33, 1.57]`. Touching the ramp edge from below triggers `this.x = previousX; this.vx = 0` (`arara-race.ts:267-275`), snagging on an invisible step.

#### B. Gameplay, Agency, Input, Athlete & World Density Defects
- **Auto-jump ramp bug (`arara-race.ts:175-176, 201-206`):** Ramps at `s = 178.7` and `s = 280.8` auto-launch the athlete (`this.jump(12.3, 2)` / `this.jump(14.5, 3)`) and grant `+2.5 m/s` + Flow for zero input. Manually jumping before the ramp edge sets `bonus = 0` and steals the reward.
- **No active trick/combo/QTE loop:** `reward()` (`arara-race.ts:78-85`) overwrites `boost` (`if (this.boost > amount) return;`). Zero combo multiplier, zero cash-in risk/reward, zero trick vocabulary, zero kinetic QTEs.
- **Input swipe reset bug (`arara-input.ts:34-49`):** Moving window resets `this.y = y` every `105 ms`, swallowing slow diagonal swipes (`> 105 ms`) while small vertical jitter (`23–48 px`) during steering triggers unintended jump/slide.
- **Athlete joint defects (`arara-athlete.ts:249-253, 310`):** (1) Left backpack strap (`tails`) sticks out horizontally like a rigid peg (`tails[i].rotation.set(-1.38 + ..., 0, k * 0.36 + ...)` applied symmetrically with wrong pivot/orientation); (2) Skin-colored gap visible on the back between jacket hem (`y = 0.167..0.31`) and pants (`y = 0`).
- **Density, Abyss & Variety Gaps (`arara-course.ts`, `arara-city.ts`, `arara-roofs.ts`, `arara-scene.ts`):**
  - Sterile stretches: `0–53 m` has only 1 vault (`s = 21`); `185–271 m` (`86 m`) has only 2 base obstacles (`218`, `246`). Roofs lack painted flow markings, rooftop AC/vents/pipes, overhead shadows, and guide breadcrumbs.
  - Missing central abyss at bifurcation: `market` (`[-5.6, 1.45]`) and `ramp`/`awning` (`[1.45, 5.6]`) touch at `x = 1.45` instead of opening a vertical drop revealing the hillside and train tracks below.
  - Repeating loop & static rival: `0–106 m`, `165–185 m`, `271–301 m` never vary; `street(b, i)` never varies (`mask = 0`); rival uses single static `tape` and disappears after `378 m`; `awning` is a pink beam on 2 poles rather than a reactive market canopy; `people` are 5 static cylinders at `s = 80..85`.

### 1.3 Environment & Tooling Reality Check (Windows Host)
Observed on `c:\Users\mathe\Desktop\FLOWSTATE-main\FLOWSTATE` (updated per `BASELINE.md` 2026-12-31):
- **Node.js / npm:** Not on global Windows `PATH`, but **Node `v22.13.1` + npm `11.6.4`** are available via `C:\Users\mathe\AppData\Local\ms-playwright-go\1.50.1` (`npm --prefix game ci` completed; 17 Vitest files / 94 tests, `typecheck`, `lint`, `build`, `budget` all run and pass).
- **Git & Git LFS:** `git 2.56.1`, `git-lfs 3.8.1` installed.
- **Browsers & Headless QA:** Google Chrome `159.0.8154.113` (`C:\Program Files\Google\Chrome\Application\chrome.exe`), Microsoft Edge, and `ms-playwright` (`chromium-1193`, `ffmpeg-1011`) exist locally. `game/scripts/visual-qa.mjs` uses pure Node 22 CDP (`CHROME_PATH` env var, defaulting to `/usr/bin/google-chrome`). On Windows, `CHROME_PATH` must point to Windows Chrome (or `visual-qa.mjs` should auto-detect standard Windows Chrome/Playwright paths when `CHROME_PATH` is unset). `--native-gl` enables host desktop GPU (`high` tier `27.8 ms` p95 vs `medium` `13.9 ms` p95) vs default SwiftShader (`1.72 fps`).
- **Native SDKs:** JDK 8 & JDK 11 (`Eclipse Adoptium`) are installed; Java 21 (used in `.github/workflows/android-debug.yml`), Android SDK, and macOS Xcode are NOT installed locally. `npx cap sync` and Gradle/Xcode config/manifest audits run locally; binary APK build runs via CI (`android-debug.yml`). Physical **Galaxy A54 / iPhone 12** devices are NOT attached locally — real mobile GPU p95 FPS, thermal soak, and 5-tester human feel checks must be explicitly flagged as pending physical hardware in audit reports (never extrapolated from SwiftShader or desktop GPU).

---

## 2. Unified Architecture & Shared Contracts

All milestones build upon **one unified FLOWSTATE engine** (evolving `Arara` continuous steering + `RacePipeline` + `ADR 0001` engine-agnostic core), retiring the legacy `WorldRenderer`/`GameApp` 3-lane greybox fork cleanly once M0 reaches `>= 8/10`.

### 2.1 Core Module Map (`game/src/`)
```
game/src/
├── core/          # [NO three/@capacitor] contracts, fixed-loop, floating-origin, event-bus,
│                  # unified-input (continuous X + vertical/flick/tap/hold), combo-chain,
│                  # kinetic-qte, difficulty-curve, run-digest, save-store
├── track/         # [NO three/@capacitor] continuous-solvability, zone-director,
│                  # segment-streamer (pooled), object-pool, solvability-simulator (4 zones)
├── modes/         # [NO three/@capacitor] parkour/, skate/, surf/, snowboard/ (profiles,
│                  # segments, trick tables, zone-specific mechanics & transitions)
├── character/     # [Three.js] flowstate-athlete (fixed rig, stylized props, board/surf/snow
│                  # attachments, acrobatic & trick poses, ink trails, stepped ~15fps toggle)
├── render/        # [Three.js] race-pipeline, surface-maps, unified-scene (zone look/palette
│                  # switcher, pooled city/coast/alpine scenery, dynamic events, reactive
│                  # camera rig, speed-lines, comic onomatopoeia & particle pools)
├── audio/         # [WebAudio] sfx-synth (24-voice cap) + adaptive-music (126 BPM 4-stem
│                  # vertical mixer + beat callback for ON BEAT +25% & diegetic pulse)
├── meta/          # [NO three/@capacitor] missions, economy, cosmetics-catalog, perks (1-of-3
│                  # + tag synergy), pity-chest, ghost-marker, daily-triathlon, outbox-sync
├── monetization/  # [NO three/@capacitor] ad-policy (D0-D2 block + post-IAP disable + cooldowns),
│                  # iap-service (no P2W), remote-config-service (A/B + local defaults)
├── analytics/     # [NO three/@capacitor] funnel-tracker, crash-reporter, consent-manager
├── platform/      # [Capacitor + Web fallbacks] ads-adapter, iap-adapter, analytics-adapter,
│                  # remote-config-adapter, consent-adapter (ATT/GDPR/LGPD), mobile-platform
└── ui/            # [DOM/CSS] flowstate-app, cover/title, hud (combo bar, style rank, QTE
                   # diegetic prompt, beat pulse), pause/poster-gameover, shop/missions/perks
```

### 2.2 Simulation, Core Convergence & Zero-GC Contracts
- **Shared Contracts Convergence (`src/core/contracts.ts`):** Extend `contracts.ts` (keeping zero `three`/`@capacitor/*` imports) with:
  - `ObstacleKind`: add `'bounce_awning' | 'zip_cable' | 'halfpipe_wall' | 'wave_tube' | 'ice_patch'`.
  - `RunnerSnapshot` / `MutableRunnerSnapshot`: add `pendingFlow`, `lastCashInFlow`, `lastTrickName`, `qteActive`, `qtePromptGesture`, `qteTimeRemainingSec`, `overdriveRemainingSec` (extending the existing `styleRank`, `comboCount`, `comboMultiplier`, `flowScore`, `deathCause`, `steppedAnimEnabled`, `beatPhase`, `originOffsetMeters`).
  - `GameEventMap`: add `'combo:trick'`, `'combo:cash_in'`, `'combo:bail'`, `'qte:start'`, `'qte:resolve'`, `'overdrive:start'`, `'overdrive:end'`.
- **Fixed Timestep (`FixedLoop`) & `FloatingOrigin`:** `dt = 1/60 s`, `maxFrameDtSec = 0.05 s` (`maxStepsPerFrame = 8`). Wire `FloatingOrigin` (`1000 m` rebase), `EventBus` (pre-allocated mutable payloads), and `DeathCause` / `DEATH_CAUSE_MESSAGES` (PT-BR `reasonPtBr` + `tipPtBr` + `obstacleKind` + `secondsSinceTransition`) directly into the unified simulation (`AraraRace` / unified runner loop), replacing hardcoded Portuguese death strings and plain `distance % 360` without losing local lap-segment coordinates (`localS`).
- **Bitset Overflow Fix (Replacing 32-bit Masks):** Replace `crossed & (1 << i)` in `arara-race.ts:214` and 32-bit `collectedMask` in `hud-state.ts` with pre-allocated `Uint32Array` bitsets (e.g., `Uint32Array(4)` = 128 bits, `bits[i >>> 5] & (1 << (i & 31))`, cleared via `.fill(0)` on segment wrap/reset) so `>= 32` hazards or collectibles per segment never wrap modulo 32.
- **Zero-Allocation Hot Paths & Zero-Realloc 1-Tap Retry:**
  - Pre-allocated `MutableRunnerSnapshot`, `ComboState`, `QteState`, `ZoneTransitionState`, `EventBus` mutable payloads, `Float32Array`/`Uint32Array` ring buffers for collectibles, hazards, particles, ink trail segments, and ghost samples.
  - Pre-allocated `THREE.InstancedMesh` / `Batch` pools and slice-loaded zone scenery (`warmSlice`, ~15 s before zone portal so transition has 0 ms hitch).
  - **1-Tap Instant Retry (`< 1 s` target):** Resets simulation state, input buffer, bitsets, particle/trail cursors, camera rig, and HUD in-place in memory — **zero Three.js geometry/material/texture/shader reallocation or scene reload** (`renderer.info.memory.{textures,geometries}` invariant across retries).
  - Automated Vitest GC-hygiene assertion: hot `step()` over 3,600 ticks (60 s) allocates zero dynamic event/state objects in steady state.

### 2.3 Unified Trick & Open-Chain Combo System (`core/combo-chain.ts`)
Implements the iPhone skate-style risk × reward chain across all 4 sports:
- **Tricks (Air / Contextual):** Directional air flicks & holds execute named tricks (`Speed Vault`, `Kong Vault`, `Wall-Kick`, `Parkour Flip` in Parkour; `Ollie`, `Kickflip`, `Heelflip`, `Shuvit`, `Grab`, `360 Spin` in Skate; `Cutback`, `Wave Aerial`, `Tube Ride` in Surf; `Indy Grab`, `Backflip`, `360°`, `Tuck Boost` in Snowboard).
- **Continuity Links (`Links`):** Keep the open chain alive across landings (`Wall-Run`, `Bounce Awning`, `Rail Grind`, `Landing Roll / Dive-to-Slide` in Parkour; `Grind`, `Manual`, `Nose-Manual`, `Revert` in Skate; `Wave Carve`, `Pump` in Surf; `Edge Carve` in Snowboard).
- **Open Chain + Cash-In:**
  - Each distinct trick/link increments `chainCount`, adds base points (× `ON BEAT +25%` if triggered inside beat tolerance), raises `comboMultiplier` (`×1 → ×2 → ×3 ...`, capped/mapped with `StyleRank` `D → C → B → A → S → S+` `[1×, 2×, 3×, 4×, 6×, 8×]`), and accumulates `pendingFlow`.
  - **Clean Landing / Chain Close (`Cash-In`):** Landing cleanly without holding a bail pose banks `pendingFlow * comboMultiplier` into `flowScore`, triggers speed boost + `45 ms` hit-stop (on big cash-ins `>= ×4`), ink/spark burst, and HUD comic stamp (`CASH-IN! +450 FLOW`).
  - **Sloppy Landing / Soft Stumble (`Bail`):** Crooked landing or `< 0.18 m` lateral graze breaks **only the unbanked `pendingFlow`**, preserves already-banked `flowScore`, triggers comic stagger + sparks + `stumble` (`3.0 s` window; 2nd graze inside `3.0 s` = fair `double_stumble` death).

### 2.4 Non-Lethal Kinetic QTE System (`core/kinetic-qte.ts`)
- **Trigger Contexts:**
  - M0 Setpieces: Over-the-train vault/leap, Mural peak launch, Central Abyss gap-clear, Rival overtake/shortcut prompt.
  - M1–M2 Transitions (~5 s sequence): `"CRASH!"` (`Parkour → Skate`), `"SPLASH!"` (`Skate → Surf`), `"FREEZE!"` (`Surf → Snowboard`), `"DROP!"` (`Snowboard → Parkour`), plus zone shortcuts/setpieces.
- **One-Handed Portrait Prompts:** Short diegetic world-anchored/lower-third arc prompt (`swipe_up`, `swipe_down`, `swipe_left`, `swipe_right`, `tap` rhythmic ring, or `hold_release`), optional light `slow-mo` (`timeScale = 0.55–0.70` over `0.45–0.75 s` real time) + dynamic camera push/tilt (`reducedMotion` disables camera tilt/slow-mo pulses).
- **Non-Lethal Invariant:** Missing or timing out a QTE **never kills the player**. Timeout/wrong gesture transitions cleanly onto the standard/safe line (`bonus = 0` or mild pace loss); hitting inside the timing window fires a `45 ms` `dt` hit-stop, signature acrobatic animation, comic onomatopoeia (`SNAP!`, `CRASH!`, `SPLASH!`, `FREEZE!`, `DROP!`), Flow burst, speed boost, and **extends the open combo chain**.

### 2.5 Stylized PBR/Toon Visual & Camera Rig (`ADR 0003` + `art-bible.md`)
- **Shared Pipeline (`RacePipeline`):** Single local RGBE IBL (`env_rio.hdr` + biome tint/sky overrides per zone), directional sun with stabilized texel-snapped `PCFShadowMap` (`1536/1024/768/512/0`), hemisphere shadow fill (indigo urban, purple sunset, turquoise coast, violet alpine — never pure black), ACES Filmic `0.98` exposure, selective HalfFloat mipmap bloom on Ultra/High, `sRGB` output.
- **Reactive Camera Rig:** `FOV` `60° → 72°` driven by speed + boost + overdrive; curve banking (`roll`), abyss/wall-run framing opening to show hillside/train/drop-off without blocking landing sightline; QTE dynamic framing; `45 ms` hit-stop & impact squash; speed-lines overlay/3D streaks scaling with Flow; ink/energy ribbons trailing sneakers/wheels/board edges. Respects `prefers-reduced-motion` (`reduced` disables roll, shake, and FOV pulses).
- **Character & Attachments:** Fixed `AraraAthlete` topology (clean jacket-to-pants seam, articulated backpack straps trailing physically with velocity/wind), swappable equipment (`skate`, `surfboard`, `snowboard`) and cosmetic skins (`char_*`, `veh_*`, `fx_*`). **`steppedAnimation15Fps` parity:** `AraraAthlete` pose evaluation quantizes animation cycle time at `15 Hz` (`Math.floor(t * 15) / 15`) when enabled (default `true`, toggled in Settings & `__FLOWSTATE_DEBUG__`), while keeping root `position`/`rotation` and `CameraRig` smooth at `60 Hz`.

### 2.5.1 Per-Subsystem Draw-Call & Frame-Time Budget (`<= 150 DC` Hard Cap)
Per `BASELINE.md`, `AraraScene` currently sits at `68–114 DC` (`52k–75k tris`) and `high` tier (`MSAA 4x` + `BloomOutput` + `1024` shadow) hits `27.8 ms` p95 on desktop Native GL while `medium` hits `13.9 ms` (`112 DC`). To stay `<= 150 DC` (operational target `<= 135 DC` across all 4 zones + transitions) and bring `high` tier `<= 16.7 ms` p95:
- **Pipeline / Shadow / Post Overhead (`<= 25 DC`):** Calibrate `high` tier in `RacePipeline` (e.g., `MSAA 2x` or `0.90–1.0` scale + selective shadow-casting flags on silhouettes only + bloom mipmap pass optimization) so `high` passes `frameMsP95 <= 16.7 ms` on host `--native-gl`.
- **Player + Rival Athletes (`<= 36 DC` combined, `<= 8,000 tris` each):** Consolidate static sub-meshes/materials inside `AraraAthlete` where articulation allows (e.g. merging torso/head/shoe trims into fewer rigid groups, disabling distant rival outline pass when `gap > 18 m` or in `low`/`minimal` tiers).
- **Active Track, Abyss & Zone Scenery (`<= 42 DC`):** Batch terrain/buildings via `Batch`/`SceneryMesh` with aggressive `far <= 112 m` (`74 m` compact) culling, `z < -4 m` behind-camera culling, and unloading exited zone geometry immediately after transition breather.
- **Props, Hazards, Dynamic City & VFX (`<= 32 DC`):** Use `InstancedMesh` / merged `Batch` for all new additions — `1 DC` for flying macaws/birds, `1 DC` for speed-lines, `1 DC` for ink/energy ribbon trail, `2 DC` for coins/Flow orbs, `1 DC` for comic particles, `1 DC` for contact shadows, and pooled batches for awnings/rails/street-art stencils.
- `visual-qa.mjs` asserts `drawCalls <= 150` and `triangles <= 600,000` (`<= 100,000` thermal target) across all checkpoints and all 4 zones.

### 2.6 Audio (`126 BPM` Vertical Stems + Synth SFX)
- `SfxSynth` (24-voice cap, pitch jitter `0.96–1.04`) + `AdaptiveMusicMixer` implementing `IAudioStemSource` at `126 BPM`: procedural WebAudio synthesized vertical stems (`drums_bass` + 4 sport stems: `parkour` funk-rock, `skate` punk-bass, `surf` solar-synth, `snowboard` electro-guitar) with bar-quantized crossfade and `ComboIntensity` layering (`0..1`), plus pluggable `.ogg` stem loading. Emits beat callbacks driving `beatPhase`, diegetic headphone/scene emissive pulse, and `ON BEAT +25%` reward (zero penalty if muted or off-beat).

### 2.7 Platform Adapters & Offline-First Meta-Game (`platform/` + `meta/` + `monetization/` + `analytics/`)
- All external services sit behind `contracts.ts` interfaces (`IAdsProvider`, `IIapProvider`, `IAnalyticsProvider`, `IRemoteConfigProvider`, `IBackendProvider`, `IHapticsProvider`) with deterministic **local/Capacitor-Preferences fallbacks** when production SDK keys are absent, and clean native plugin hooks ready for production credentials.
- **Ad Policy Guard (`monetization/ad-policy.ts`):** Pure, unit-tested state machine enforcing:
  1. Interstitials **strictly blocked on D0–D2** (`daysSinceInstall < 3`).
  2. Interstitials **permanently disabled** if `iapProvider.hasAnyPurchase()` (including `remove_ads` or any cosmetic/pass IAP).
  3. Post-D3 non-payers: max `1` interstitial per `3` completed runs AND minimum `180 s` cooldown between interstitials.
  4. Rewarded ads strictly opt-in (`revive_shield`, `double_run_coins`, `epic_test_drive`, `mission_reroll`, `daily_chest`), proactively preloaded with a **`<= 2000 ms` readiness timeout/abandonment guard** (`status: 'unavailable'` on timeout, never blocking UI), and capped at `3` offers/session.
  5. **`starter_pack` offer gate:** blocked during the first minute (`elapsedSessionSec < 60`) AND until the first meta/mission goal is completed (D1/D2).

---

## 3. Sequential Milestone Breakdown & File Ownership

### Milestone M0 Closure — Elevate `Voo da Arara` (`4 → >= 8.0 / 10`) & Unify Engine
**Gate Required Before M1 Starts:**
1. Fix all **7 hitbox/collision bugs** + **auto-jump ramp bug** + **105 ms input reset bug** + **2 athlete joint defects** + **32-bit bitmask overflow** (`Uint32Array` bitsets).
2. Break **"Subway Surfers Syndrome"** (`> 5.0` cap): active timed maneuvers (`Speed Vault/Kong`, continuous `Wall-Run + visual exit + diagonal Wall-Kick`, `Bounce Awning`, `Grind Rail`, air flicks, `Landing Roll / Dive-to-Slide Boost`), open-chain combo + `Cash-In` (`bail/stumble` breaks only unbanked chain), and first **non-lethal Kinetic QTEs** (train pass, mural exit, abyss leap, shortcut/overtake).
3. **World Density, Central Abyss, Dynamic Events & Identity:** open the central abyss between `market` and `ramp/mural` (`x = 1.45`) showing hillside & moving train; eliminate sterile stretches (`<= 25 m` max gap between interactive elements); add rooftop props, painted street-art gameplay stencils, reactive market awnings, flying macaws/birds (instanced `1 DC`), animated clothesline/cable car, post-lap procedural variety across all segments (`0..360 m+`), and persistent adaptive rival beyond `378 m`.
4. **Camera, Juice & `high` Tier Timing Optimization:** banking, abyss/wall-run framing, FOV `60°–72°`, `45 ms` hit-stop, speed lines (`1 DC`), ink/energy trails (`1 DC`), diegetic 126 BPM headphone/scene pulse, `steppedAnimation15Fps` toggle in `AraraAthlete`/Settings, `"Quase"` PB comparison + `DeathCause` PT-BR (`reasonPtBr` + `tipPtBr`) on result poster, and optimize `RacePipeline` `high` tier so `--timing --native-gl` drops from `27.8 ms` to `<= 16.7 ms` p95 while keeping total `drawCalls <= 150`.
5. **Unify Entry, Debug Parity & Retire Legacy Fork Cleanly:**
   - Remove the `?classic=1` dual-game runtime fork in `src/main.ts` so `playArara` / unified FLOWSTATE engine is the single canonical runtime.
   - Extend `window.__FLOWSTATE_DEBUG__` in `arara-game.ts` to full parity: `startRun`, `freeze`, `stepSimulation`, `getState`, `getMetrics`, `getGraphicsInfo`, `getSceneInfo`, `getColdStartMs`, `setQuality`, `setQualityTier`, `setSteppedAnimation`, `setCameraDebugPose`, `triggerGesture` (`swipe_*`, `tap`, `hold_start`, `hold_end`, `double_tap`), `triggerQte`, `triggerZoneTransition`, `forceState`, and full `getSnapshot()` (`coins`, `flowScore`, `pendingFlow`, `styleRank`, `comboCount`, `comboMultiplier`, `modality`, `activeQte`, `deathCause`, `steppedAnimEnabled`, `opponent`, `result`, `margin`).
   - Retire superseded legacy files (`world-renderer.ts`, `game-app.ts`, `hud.ts`, `styles.css`, `toon-material.ts`, `outline-pass.ts`, `camera-rig.ts`, `runner-avatar.ts`) **only alongside migrating their 4 dependent test suites**: `runner-avatar.test.ts` → `arara-athlete.test.ts` (`<= 8,000 tris`, `steppedAnimation15Fps`, joint continuity), `ui.test.ts` (decoupled from `PARKOUR_CHUNKS`, testing unified `DeathCause`, `ComboState`, `"Quase"` PB, `UiStateMachine`, `DirtyHudTracker`), `track.test.ts` & `solvability-simulator.test.ts` (`test:solvability` in `package.json` / `.github/workflows/ci.yml` kept 100% green).
6. **Verify (Automated Code/Proxy Gate vs Physical Device Gate):**
   - **Automated & Proxy Gate (Executable here):** Before/after screenshots on identical camera poses + close-ups, `10,000`-lap solvability + hitbox/zero-alloc-retry unit tests, `visual-qa.mjs` (`<= 150 DC`, `0` errors, `high` p95 `<= 16.7 ms` on `--native-gl` desktop proxy), and independent reviewer audit `>= 8.0` on all 4 sub-scores under proxy labeling.
   - **Physical Hardware & Human Gate (`barra-de-qualidade.md` Rule 4):** Real Galaxy A54 / iPhone 12 GPU `p95 <= 16.7 ms` + `15–30 min` thermal soak + 5 external human playtesters (rival on/off, `>= 3/5` understand in `5 s`, fair death, "de novo") — explicitly flagged `PENDING PHYSICAL DEVICE` in automated reports until executed on real phones (never extrapolated from SwiftShader or desktop GPU).

#### M0 Hitbox Alignment Table (Visual Mesh vs Collider — Player-Favorable Invariant)

| Hazard / Surface | Visual Dimension (m) | Old Collider (Broken) | Target Player-Favorable Collider |
|---|---|---|---|
| `hurdle` | Width `[l, r]`, depth `0.65–0.8`, top `1.045 m` | `±0.27 m` X, `±0.25 m` Z, top `1.05 m` (`0.5 cm` margin!) | Lethal core inset `-0.14 m` X, `-0.12 m` Z, lethal top `0.90 m`; outer shell `[inset, visual + 0.04 m]` = soft stumble / vaultable tip-graze up to `1.08 m`. |
| `tank` | Cylinder radius `R = (r - l)/2` (`2.58–2.60 m`), sign `+0.11 m` front | Circular hit vs rectangular stumble; `depth` ignored | True circular core radius `R - 0.14 m`, height `3.20 m`; outer ring `[R - 0.14, R + 0.02]` = soft stumble; sign flush inside cylinder radius. |
| `vault` (skylight) | `[l, r]`, depth `1.6 m`, height `0.98 m` | Passive auto-trigger at `dz = -2.65`, `±0.27 m` X | Approach window `dz in [-1.45, -0.35]` inside `[l, r]`: swipe-up / tap executes **Speed Vault / Kong** (`+2.2 m/s` + Flow + combo link); hitting without vault at `y < 0.78` = soft stumble (never instant death on skylight). |
| `pipe` | Overhead beam `[l, r]`, depth `1.25–1.4`, underside `1.21 m`, top `2.235 m`, side posts at `l, r` | Death at `dz = -0.95` (`25 cm` early), posts ghosted, top `16 cm` ghosted | Beam Z aligned to visual `[-d/2 + 0.08, +d/2 - 0.08]`, underside clearance `1.25 m` (slide passes cleanly), top `2.24 m` (jump clears above `2.24 m`), solid side posts (`width 0.14 m` at `l, r`) give soft stumble if grazed. |
| `awning` (market) | Redesigned elastic canopy `[l, r]` | Shared red/pink beam causing stumble | Top surface acts as **Bounce Canopy** (`y = top`, launches `vy = 14.5 m/s` + combo link + canopy mesh squash); sliding underneath gives Speed Slide `+1.5 m/s` + Flow. |
| `wall_run_panel` | Mural `s = 54..86`, `x = 5.15` | 1-frame gate `before < 64 && s >= 64 && x >= 3.05 && y > 0.8` | Continuous entry zone `s in [58, 76]`, `x >= 2.85`, `y >= 0.35` (auto-snap on approach or swipe-right/hold); painted target exit zone `s in [75, 84]` with glowing arara beak cue; diagonal wall-kick aims reliably onto bridge (`x_target ~ 3.4`, `y` arc guaranteed). |
| `roofs` adjacency | `market` `[-5.6, 0.9]`, central abyss `(0.9, 2.1)`, `ramp` `[2.1, 5.6]` | `±0.12 m` overlap at `1.45 m` causing `vx = 0` snag | Zero overlap (`0.00 m` tolerance on side edges); central open abyss between `market` and `ramp/mural`; smooth lateral step-deflection (`slide along edge`) instead of `vx = 0` freeze; ramps require manual jump/flick in top `4 m` for full boost (no auto-jump stealing bonus!). |

#### M0 File Ownership
- `game/src/core/{contracts.ts,arara-input.ts,floating-origin.ts,event-bus.ts,combo-chain.ts,kinetic-qte.ts}` (shared contracts convergence, smooth vertical gesture detector without 105 ms wipe, `FloatingOrigin` + `EventBus` wiring, zero-GC open combo chain & non-lethal QTE state machine)
- `game/src/modes/parkour/{arara-course.ts,arara-race.ts,arara-race.test.ts}` (`Uint32Array` hazard/collectible bitsets, player-favorable hitboxes, manual ramp agency, `DeathCause` PT-BR)
- `game/src/character/{arara-athlete.ts,arara-athlete.test.ts}` (joint fixes, `steppedAnimation15Fps` quantization, acrobatic/vault/wall-kick/flip/roll poses, DC consolidation, ink trail emitters)
- `game/src/render/{arara-scene.ts,arara-roofs.ts,arara-city.ts,arara-mesh.ts,race-pipeline.ts}` (central abyss, dense props, street-art stencils, dynamic train/birds/awnings/cable-car, camera banking/FOV/speed-lines/ink trails, hit-stop, `high` tier frame-time optimization)
- `game/src/ui/{arara-game.ts,arara-view.ts,arara.css,hud-state.ts,ui.test.ts}`, `game/src/main.ts` (combo HUD, `"Quase"` PB + `DeathCause` PT-BR poster, QTE diegetic prompt, zero-realloc 1-tap retry, full `__FLOWSTATE_DEBUG__` parity, unified entrypoint + legacy retirement)
- `game/src/track/{solvability.ts,solvability-simulator.ts,solvability-simulator.test.ts,track.test.ts}`, `game/scripts/visual-qa.mjs`, `game/package.json`
- `docs/01-gdd/modalities/parkour.md`, `docs/03-architecture/system-architecture.md`, `docs/04-production/m0-voo-da-arara.md`, `ROADMAP.md`, `changelog.md`

---

### Milestone M1 — Skate Zone + `Parkour → Skate` `"CRASH!"` QTE
**Pre-condition:** M0 Gate approved (`>= 8.0/10` across all 4 dimensions).
- **Zone 2 (`Skate` — Ladeira & Orla Urbana):**
  - `SKATE_PROFILE`: `continuous_carve` (`0.14 s` lateral response), `baseSpeedMps: 17`, `maxSpeedMps: 27`, `jumpVelocityMps: 14.2`, `gravityMps2: 32`, `dutchAngleMaxDeg: 2.5`.
  - **1-Hand Portrait Skate Controls & Combos:**
    - `Hold` on ground/ramps charges `Ollie` / `Big Air` (higher jump on release).
    - Directional air flicks (`swipe_left/right/up/down` + `tap` while airborne) trigger distinct tricks: `Kickflip`, `Heelflip`, `Pop Shuvit`, `Melon/Indy Grab`, `360 Spin` with matching board/athlete 3D animations.
    - **Continuity Links:** magnetic rail snap onto `grind_rail` (`Grind`), `swipe_down` on landing holds `Manual / Nose-Manual` balance window, `tap` on landing executes `Revert` to keep chain alive across flat ground.
    - **Cash-In:** Clean landing with wheels aligned banks accumulated combo multiplier into Flow/speed/Style Rank; crooked landing or mid-grind bail breaks unbanked chain (`soft stumble`).
  - **Risk × Reward Lines:** Curated Skate segments present visible safe line vs elevated rail/gap risk line (coins/Flow orbs hugging hazard edge) before commitment point; safe line remains viable.
  - **Carry-Over Physics & `Parkour → Skate` `"CRASH!"` QTE:** Entering transition carries player speed & open combo multiplier; breakable billboard `"CRASH!"` triggers ~`5 s` choreographed QTE (non-lethal: miss breaks through standard ramp onto skate; timed hit triggers `45 ms` hit-stop, Flow burst, extends combo, and launches onto high grind rail). `1.2 s` post-transition invulnerability + `5–8 s` safe intro.
  - **Visual Identity (`art-bible.md`):** Sunset pink/orange banded sky, palm silhouettes, golden/magenta coastal boardwalk, glowing turquoise/sun-yellow grind rails, long purple shadows.

#### M1 File Ownership
- `game/src/modes/skate/{skate-profile.ts,skate-course.ts,skate-tricks.ts,skate-race.test.ts}` (new, engine-agnostic)
- `game/src/track/zone-director.ts` (new: zero-GC multi-zone cycling, pre-warm scheduling, speed/combo carry-over across transitions)
- `game/src/character/skate-rig.ts` (new: skateboard mesh `800–1,500 tris` + flip/spin/grind/manual poses)
- `game/src/render/skate-scenery.ts` (new: coastal boardwalk/hillside/halfpipe/rails/sunset palette & IBL tinting)
- `game/src/audio/adaptive-music.ts` (new: `IAudioStemSource` 126 BPM vertical synth/ogg mixer with Parkour + Skate stems)
- `docs/01-gdd/modalities/skate.md` (new from `TEMPLATE-modality.md`), `docs/01-gdd/02-modalities-spec.md`, `docs/03-architecture/system-architecture.md`, `docs/04-production/scope-matrix.md`, `ROADMAP.md`, `changelog.md`

---

### Milestone M2 — Surf & Snowboard + Complete 4-Zone Cycle
**Pre-condition:** M1 Gate approved.
- **Zone 3 (`Surf` — Arrebentação):**
  - `SURF_PROFILE`: `continuous_carve` (`0.18 s` hydrodynamic inertia), `baseSpeedMps: 16`, `maxSpeedMps: 26`, `dutchAngleMaxDeg: 7.0`.
  - **Gameplay:** Sculpted curling wave wall (`wave_face`) + hollow tube (`wave_tube`). Carve up/down the wave face; `tap` = `Cutback` spray burst; `swipe_up` near lip = `Wave Aerial` (chain air tricks); `hold` inside tube = `Tube Ride / Pump` (continuous risk-reward Flow accumulation, closing lip telegraphed ahead). Hazards: `rock`, `buoy`, `surfer`.
  - **Visual Identity:** Electric turquoise/cyan water bands, stylized foam crest, coral accents, comic droplet spray.
- **Zone 4 (`Snowboard` — Montanha Alpina):**
  - `SNOWBOARD_PROFILE`: `continuous_carve` (`0.16 s` aggressive edge carve), `baseSpeedMps: 19`, `maxSpeedMps: 30`, `dutchAngleMaxDeg: 6.5`.
  - **Gameplay:** Groomed snow (`snow_groomed`), deep powder (`snow_powder`, `0.85×` speed + comic snow spray), ice sheet (`ice_sheet`, `1.18×` speed + reduced lateral grip), alpine kicker ramps, `slalom_gate`, `tree`. Tricks: `Grab` (`hold` in air), `Backflip` / `360°` (flicks), `Tuck` (`swipe_down`), `Edge Carve` continuity link.
  - **Visual Identity:** Cool icy white, indigo sky, violet shadows, neon-red slalom flags, dark-green flat-shaded pines.
- **Complete 4-Zone Loop & QTE Transitions:**
  1. `Parkour → Skate`: `"CRASH!"` (breakable billboard → ramp)
  2. `Skate → Surf`: `"SPLASH!"` (boardwalk pier → board morph on wave)
  3. `Surf → Snowboard`: `"FREEZE!"` (wave tube freezes into alpine ice chute — signature clip hook!)
  4. `Snowboard → Parkour`: `"DROP!"` (alpine viaduct/cable car → rooftop landing)
- **M2 Mechanics (`ROADMAP.md`):**
  - **Hidden Shortcut per Zone:** 1 skill-gated fast line per zone with subtle visual clue (off-line coin arc / unlikely rail / wave lip gap / pine gap).
  - **Rare Overdrive Power Spike:** Rare pickup/bar fill granting short invulnerability + high speed + FOV/hit-stop pulse with clear expiry telegraph before ending.
  - **Sawtooth Audit & Headless 4-Zone E2E Integration Test (`game/src/modes/four-zone-e2e.test.ts`):**
    - Single automated Vitest integration test executing the real simulation loop deterministically across all 4 zones (`Parkour → Skate → Surf → Snowboard → Parkour`), explicitly asserting:
      1. **All 4 QTE Transitions & Carry-Over:** `"CRASH!"`, `"SPLASH!"`, `"FREEZE!"`, and `"DROP!"` fire in order with speed/combo carry-over.
      2. **Both QTE Outcomes (Non-Lethality):** At least one transition QTE resolved with timed input (Flow burst + combo extension + `45 ms` hit-stop) AND at least one transition QTE missed/timed out (non-lethal: `locomotion !== 'dead'`, player enters destination zone safely with `1.2 s` invulnerability).
      3. **Combo Cash-In & Bail/Stumble:** Chained tricks + continuity links bank `pendingFlow * multiplier` into `flowScore` on clean landing (`cash-in`), and a crooked landing / `< 0.18 m` graze (`bail/stumble`) clears `pendingFlow` while preserving already-banked `flowScore`.
      4. **Fair Death & 1-Tap Instant Retry:** Deterministic hazard collision produces structured `DeathCause` (`code`, PT-BR `reasonPtBr` + `tipPtBr`, `obstacleKind`), followed by instant retry resetting run state cleanly (`distanceMeters === 0`, `flowScore === 0`, `locomotion` grounded, `deathCause === null`).
    - Plus `solvability-simulator.test.ts` validating `10,000` combinations per sport across all 4 sports, and `visual-qa.mjs` capturing all 4 zones & transitions (`<= 150 DC`).

#### M2 File Ownership
- `game/src/modes/surf/{surf-profile.ts,surf-course.ts,surf-race.test.ts}`
- `game/src/modes/snowboard/{snowboard-profile.ts,snowboard-course.ts,snowboard-race.test.ts}`
- `game/src/modes/four-zone-e2e.test.ts` (headless 4-zone E2E integration test)
- `game/src/track/solvability-simulator.test.ts` (extended to validate all 4 sports × 10k combinations)
- `game/src/character/surf-snow-rig.ts` (surfboard & snowboard attachments + tube/carve/backflip poses)
- `game/src/render/{surf-scenery.ts,snowboard-scenery.ts}`
- `game/src/audio/adaptive-music.ts` (add Surf & Snowboard stems at 126 BPM)
- `docs/01-gdd/modalities/{surf.md,snowboard.md}` (new from `TEMPLATE-modality.md`), `docs/01-gdd/{02-modalities-spec.md,03-world-and-biomes.md}`, `docs/03-architecture/system-architecture.md`, `docs/04-production/scope-matrix.md`, `ROADMAP.md`, `changelog.md`

---

### Milestone M3 — Meta-Game, Fair Monetization, Analytics & Remote Config
**Pre-condition:** M2 Gate approved.
- **Meta-Game (`src/meta/`, zero `three`/`@capacitor/*` imports):**
  - `economy.ts`: Coins + Flow wallets, transaction ledger, `1×–30×` permanent mission multiplier, offline-first persistence + `SyncDeltaItem` outbox.
  - `missions.ts`: 3 concurrent cross-sport missions (daily/weekly, reroll via rewarded ad, completion awards coins/multiplier).
  - `cosmetics.ts`: Multi-sport outfits, boards (skate/surf/snow), ink trails, comic onomatopoeia packs (6–10 starter catalog items, purely cosmetic — zero gameplay stat boosts).
  - `perks.ts`: Between-run **1-of-3 behavioral perk choice** (never generic `+x%`; e.g., `Rail-to-Wave Momentum`, `Bounce Magnet`, `Beat Shield`, `Tube Overcharge`) with **Tag Synergy** (`grind` tag feeds `tube` tag, `vault` feeds `air`, etc.).
  - `pity-chest.ts`: Surprise chest with guaranteed floor reward + deterministic pity counter for rare cosmetic drop; **explicitly enforces `realMoneyPurchasable: false` invariant**.
  - `ghost-marker.ts`: Lightweight personal-best distance marker / quantized ghost (`Float32Array` distance samples) showing live `±m` vs PB.
  - `daily-triathlon.ts`: Deterministic daily global seed (`fetchDailyTriathlonSeed`) + `RunDigest` submission & sanity check.
  - **"Um recurso, dois usos (avaliar)" (`ROADMAP.md` M3):** Evaluate Flow spent on revive vs run boost/perk and record the explicit anti-P2W design decision in `docs/01-gdd/04-economy-and-liveops.md` + `changelog.md` **before** implementing any Flow-spend path (only enable if guaranteed non-P2W and skill-earned).
- **Monetization (`src/monetization/`, zero `three`/`@capacitor/*` imports):**
  - `ad-policy.ts`: Enforces D0–D2 interstitial block, permanent post-IAP interstitial removal, `>= 180 s` cooldown, `1 in 3` run cap post-D3, rewarded opt-in caps (`<= 3/session`), and `<= 2000 ms` rewarded readiness timeout/abandonment guard.
  - `iap-service.ts`: Catalog (`cosmetic`, `remove_ads`, `season_pass` $4.99–$6.99 / 28 days, `starter_pack` blocked in first minute `elapsedSessionSec < 60` AND until first goal completed), receipt verification hook + local mock fallback.
  - `remote-config-service.ts`: Versioned snapshot cache (`RemoteConfigSnapshot`), deterministic A/B bucket assignment by install ID, full offline defaults fallback.
- **Analytics & Consent (`src/analytics/`, zero `three`/`@capacitor/*` imports):**
  - `funnel-tracker.ts`: Implements all 12 `AnalyticsEventName` events from `telemetry-plan.md` (`run_start`, `modality_transition`, `run_end`, `tutorial_step`, `death_by_obstacle`, `post_transition_death`, `ad_rewarded_complete`, `ad_interstitial_shown`, `iap_purchase`, `mission_complete`, `event_join`, `perf_tier_changed`) respecting `PrivacyConsentState`.
- **Platform Adapters (`src/platform/`):**
  - Concrete provider wrappers (`ads-adapter.ts`, `iap-adapter.ts`, `analytics-adapter.ts`, `remote-config-adapter.ts`, `consent-adapter.ts`) supporting configurable external keys via `import.meta.env` / remote bootstrap and seamless local simulation fallbacks when keys are absent.
- **UI (`src/ui/`):** Shop, Missions, Garage/Cosmetics, 1-of-3 Perks modal between runs, Pity Chest reveal, Fair Monetization prompts (opt-in Rewarded Revive / Double Coins), Settings/Privacy toggles.

#### M3 File Ownership
- `game/src/meta/*` (all new files)
- `game/src/monetization/*` (all new files)
- `game/src/analytics/*` (all new files)
- `game/src/platform/{ads-adapter.ts,iap-adapter.ts,analytics-adapter.ts,remote-config-adapter.ts,consent-adapter.ts,index.ts}`
- `game/src/ui/meta-screens.ts`, `game/src/ui/meta.css`
- `docs/01-gdd/04-economy-and-liveops.md`, `docs/04-production/{telemetry-plan.md,scope-matrix.md}`, `ROADMAP.md`, `changelog.md`

---

### Milestone M4 — Native Capacitor iOS/Android, Consent/Privacy, ASO & Store Deliverables
**Pre-condition:** M3 Gate & automated tests passing.
- **Key-Free Safe Native Packaging Strategy:** Keep `game/package.json` on the verified Capacitor 8 core plugins (`@capacitor/core`, `app`, `haptics`, `preferences`, `screen-orientation`, `splash-screen`, `status-bar`) plus configurable JS/Capacitor-ready provider bridges (`src/platform/*-adapter.ts`) so the native app **never crashes at startup** when `GADApplicationIdentifier` / `AppLovinSdkKey` / store billing keys are absent (adding third-party AdMob/MAX native AAR/Pods only when store keys are supplied, or gating initialization behind explicit build-time/manifest flags).
- **Android Native (`game/android/`):**
  - Verify `applicationId "com.flowstate.runner"`, `minSdkVersion >= 24`, `targetSdkVersion 36`, `versionCode`/`versionName` sync, portrait lock in `AndroidManifest.xml`, `INTERNET` + `com.google.android.gms.permission.AD_ID` declared cleanly for ad mediation readiness.
  - Enable release shrinking in `game/android/app/build.gradle` (`minifyEnabled true`, `shrinkResources true`) paired with explicit keep rules in `proguard-rules.pro` (`com.getcapacitor.**`, `com.flowstate.runner.**`, WebView `@JavascriptInterface`).
  - Adaptive icons (`mipmap-*`) & splash (`drawable*/splash.png`) aligned with Hi-Fi Rush FLOWSTATE branding (`#191438` night indigo), `npm --prefix game run cap:sync:android` clean.
- **iOS Native (`game/ios/`):**
  - Verify `Info.plist`: `CFBundleDisplayName` = `FLOWSTATE`, `CFBundleIdentifier` = `$(PRODUCT_BUNDLE_IDENTIFIER)` (`com.flowstate.runner` in `project.pbxproj`), **lock BOTH `UISupportedInterfaceOrientations` AND `UISupportedInterfaceOrientations~ipad` to `UIInterfaceOrientationPortrait`** (one-handed portrait contract across iPhone & iPad), **`NSUserTrackingUsageDescription`** (ATT prompt copy in PT-BR/EN), `SKAdNetworkItems` ready structure, `ITSAppUsesNonExemptEncryption = false`, Privacy Manifest (`PrivacyInfo.xcprivacy`) declaring `UserDefaults` / no unconsented tracking, `AppIcon.appiconset` & `Splash.imageset` updated.
  - Add `"cap:sync:ios": "npx cap sync ios"` and `"cap:sync": "npx cap sync"` to `game/package.json` (Capacitor 8 uses `CapApp-SPM` Swift Package Manager, so `cap sync ios` syncs `dist/` and `Package.swift` cleanly even on Windows/Linux without requiring CocoaPods).
- **Consent & Privacy Flow:**
  - First-launch non-intrusive GDPR/LGPD consent + iOS ATT pre-prompt (`ConsentManager`), privacy settings re-accessible from Settings (`AJUSTES → Privacidade`), analytics/ads gated strictly by `PrivacyConsentState`.
- **ASO & Documentation Deliverables:**
  - Update `docs/04-production/mercado-aso.md` with complete store listing metadata (PT-BR & EN titles, subtitles, short/full descriptions, keywords, age rating notes, privacy disclosures, screenshot storyboard slots 1–5, 15s trailer script, release checklist for App Store Connect & Google Play Console).
  - Generate store screenshot/icon QA assets via `visual-qa.mjs` in `game/qa-artifacts/`.
  - Update `docs/DEPENDENCIES.md` (every new package/asset/license), `README.md`, `ROADMAP.md`, `changelog.md` (full chronological record from R1 audit through M4), and a verified performance/audit report (`docs/04-production/release-readiness-audit.md`) explicitly stating the execution environment (Headless Chrome SwiftShader / `--native-gl` desktop GPU vs pending physical Galaxy A54 / iPhone 12 device checks).

#### M4 File Ownership
- `game/package.json`, `game/capacitor.config.ts`, `game/android/**`, `game/ios/**`
- `docs/04-production/mercado-aso.md`, `docs/04-production/release-readiness-audit.md`, `docs/DEPENDENCIES.md`, `README.md`, `ROADMAP.md`, `changelog.md`
- `game/scripts/validate-native.mjs` (new CI-friendly structural validator for Android/iOS manifests, `Info.plist` iPhone+iPad portrait lock, `PrivacyInfo.xcprivacy`, `minifyEnabled`/ProGuard rules, icons, splash, `dist/` sync, and combined `dist/` + native `res`/`Assets.xcassets` bundle budget `<= 150 MB`)

---

## 4. Canonical Verification Commands & Acceptance Mapping

All commands run from `c:\Users\mathe\Desktop\FLOWSTATE-main\FLOWSTATE` (using Node `v22.13.1` + npm `11.6.4` on PATH, e.g. `C:\Users\mathe\AppData\Local\ms-playwright-go\1.50.1` on this Windows host):

| Check | Exact Command | Pass Criterion |
|---|---|---|
| Install deps | `npm --prefix game ci` | Clean lockfile install, 0 audit blockers |
| Typecheck | `npm --prefix game run typecheck` | `tsc --noEmit` exits `0` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| Lint & Boundaries | `npm --prefix game run lint` | `eslint .` exits `0`, zero `three`/`@capacitor/*` imports in `ENGINE_AGNOSTIC_DIRS` |
| Unit & Integration Tests | `npm --prefix game test -- --run` | 100% Vitest pass (hitboxes, `Uint32Array` bitsets, combos + cash-in/bail, QTE success/miss, 4-zone E2E test, ad policy D0–D2/post-IAP/2s timeout/starter-pack gate, meta/missions/shop/pity, analytics, remote config fallbacks, zero-GC/zero-realloc retry) |
| 4-Zone Solvability | `npm --prefix game run test:solvability` | 10,000+ combinations/sport at min/mid/max speeds, 0 failures |
| Production Build | `npm --prefix game run build` | `vite build` succeeds cleanly into `game/dist/` |
| Bundle Budget | `npm --prefix game run budget` | Total `dist/` `<= 100 MB` target (`< 160 MB` hard fail); native wrapper + assets `<= 150 MB` |
| Standalone Build | `npm --prefix game run build:standalone` | Self-contained HTML loads with 0 external requests |
| Visual QA & Timing (Windows) | `$env:CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"; node game/scripts/visual-qa.mjs` and `--timing --native-gl` | 0 console/page errors, `drawCalls <= 150`, `triangles <= 600,000` (`<= 100,000` target), `high` p95 `<= 16.7 ms` on `--native-gl` proxy, captures saved in `game/qa-artifacts/`, environment explicitly logged |
| Native Capacitor Sync | `npm --prefix game run cap:sync` (and `node game/scripts/validate-native.mjs`) | Both `android/` and `ios/` sync cleanly without structural/manifest/plist/budget errors |

### Acceptance Criteria Traceability (`ORIGINAL_REQUEST.md`)
- **R1 + Tests + Budget:** Covered by M0 audit fixes + `typecheck` + `lint` + `vitest` + `budget` + `changelog.md`.
- **R2 + R3 (M0–M2 Quality & 4 Zones):** Covered by M0 closure (`>= 8.0` independent audit against `barra-de-qualidade.md`, before/after screenshots, 7 hitboxes fixed), M1 Skate, M2 Surf/Snowboard + headless 4-zone loop test proving all 4 transitions (`CRASH!`, `SPLASH!`, `FREEZE!`, `DROP!`), open combos + cash-in, fair death, 1-tap retry.
- **R4 (Meta, Fair Monetization, Native):** Covered by M3 Vitest suite (missions, shop, D0–D2 interstitial block + post-IAP disable, analytics funnel, remote config local fallback) + M4 Capacitor iOS/Android sync & structural validation + consent/ATT.
- **R5 (Docs & ASO):** Covered by `changelog.md`, `docs/DEPENDENCIES.md`, `docs/04-production/mercado-aso.md`, and `docs/04-production/release-readiness-audit.md`.
