# Stage-1 Specification Review: `SPEC.md` vs `ORIGINAL_REQUEST.md` & Repository

**Verdict:** **9 Actionable Gaps / Risks Identified** (fix in `SPEC.md` before implementation begins).

---

## Checked Files & Ground Truth
- `ORIGINAL_REQUEST.md`, `ROADMAP.md`, `AGENTS.md`
- `docs/01-gdd/{00-game-overview,01-core-loop-and-controls,02-modalities-spec,03-world-and-biomes,04-economy-and-liveops}.md`
- `docs/02-art-and-audio/art-bible.md`, `docs/03-architecture/{mobile-performance,system-architecture}.md`, `docs/03-architecture/adr/{0001,0002,0003}*.md`
- `docs/04-production/{barra-de-qualidade,m0-voo-da-arara,mercado-aso,scope-matrix,telemetry-plan}.md`, `docs/DEPENDENCIES.md`
- `game/{package.json,tsconfig.json,eslint.config.js,capacitor.config.ts,vite.config.ts}`
- `game/src/{main.ts,core/contracts.ts,core/arara-input.ts,core/index.ts,modes/parkour/arara-race.ts,modes/parkour/arara-course.ts,modes/parkour/arara-race.test.ts,modes/parkour/parkour-profile.ts,character/arara-athlete.ts,render/arara-scene.ts,render/arara-roofs.ts,render/race-pipeline.ts,render/world-renderer.ts,ui/arara-game.ts,ui/arara-view.ts,ui/game-app.ts,ui/ui.test.ts,platform/mobile-platform.ts,track/solvability-simulator.test.ts}`
- `game/scripts/{visual-qa.mjs,verify-bundle-budget.mjs}`
- `game/android/{app/build.gradle,variables.gradle,app/src/main/AndroidManifest.xml}`, `game/ios/App/App/Info.plist`, `.github/workflows/{ci.yml,android-debug.yml}`

---

## Actionable Gaps & Risks

### 1. Core Convergence & Legacy Retirement Leave CI/Tests & `contracts.ts` Unreconciled
- **Gap:** `SPEC.md` §1.1 states `AraraRace` *"Must converge onto shared zero-GC core!"* (`hfsm.ts`, `input-buffer.ts`, `floating-origin.ts`, `event-bus.ts`, `contracts.ts`), yet §3 M0 File Ownership omits `contracts.ts`, `hfsm.ts`, `floating-origin.ts`, and `event-bus.ts`.
- **Concrete Conflict:**
  - `AraraRace` currently uses `distance % 360` with `-s` Z-rendering (`arara-scene.ts`) instead of `FloatingOrigin` (`1000 m` rebase), emits hardcoded strings (`'Desvie do reservatório'`) instead of `DeathCause` / `DEATH_CAUSE_MESSAGES`, and `contracts.ts` (`GameEventMap`, `RunnerSnapshot`, `ObstacleKind`) lacks fields/events for open-chain combo `cash-in`/`bail`, kinetic QTEs, bounce awnings, and overdrive.
  - `SPEC.md` does not specify whether legacy `WorldRenderer`, `GameApp`, `RunnerAvatar`, and `PARKOUR_CHUNKS` are deleted or kept disconnected from `main.ts`. Deleting them without migrating `game/package.json` (`test:solvability` -> `src/track/solvability-simulator.test.ts`), `ui.test.ts`, `runner-avatar.test.ts`, and `track.test.ts` will break `.github/workflows/ci.yml`.
- **Required Fix:** Explicitly specify the convergence contract (`contracts.ts` extensions, `FloatingOrigin` & `DeathCause` wiring into the unified engine) and the exact retirement/migration plan for legacy `WorldRenderer`/`GameApp` files and their 4 dependent test suites.

### 2. Unaddressed 32-Bit Hazard Bitmask Overflow When Increasing M0 Map Density (`arara-race.ts:214`)
- **Gap:** `SPEC.md` M0 increases map density to eliminate sterile stretches (`<= 25 m` gap across `360 m` + variants), which will push `course.hazards.length` to or beyond 32 hazards.
- **Concrete Bug:** `arara-race.ts:214` tracks crossed hazards with `this.crossed & (1 << i)` — JavaScript bitwise shifts wrap modulo 32 (`1 << 32 === 1`), which will silently skip/double-collide wrong hazards once `hazards.length > 32` (same risk for `collectedMask` in `hud-state.ts` if `collectibles.length > 32`).
- **Required Fix:** Require replacing 32-bit bitmasks with pre-allocated `Uint8Array` / `Uint32Array` bitsets (zero-GC) for hazards and collectibles.

### 3. Draw-Call Ceiling (`<= 150 DC`) Risk in `AraraScene` Across M0–M2
- **Gap:** Per `m0-voo-da-arara.md`, `AraraScene` already hits **68–114 draw calls** and **52k–75k triangles** at start, with `AraraAthlete` alone consuming ~28 DC per character (14 joint groups × mesh + `BackSide` outline = ~56 DC for player + rival).
- **Risk:** Adding central abyss hillside, dense rooftop props, street-art stencils, reactive awnings, birds/macaws, cable car, speed lines, ink trails, and Skate/Surf/Snowboard transition pre-warming without draw-call budgeting will breach `MOBILE_PERF_BUDGET.maxDrawCalls` (`150`, including shadow + bloom passes) and `100k` thermal triangles.
- **Required Fix:** Specify per-subsystem draw-call budgets, geometry batching/instancing (`Batch`/`InstancedMesh`) for new props/VFX/birds/trails, athlete mesh/outline consolidation if needed, and active zone unloading/culling during transitions, verified by automated `visual-qa.mjs` assertions across all 4 zones.

### 4. Conflict Between Headless/Desktop Audit & `barra-de-qualidade.md` Real-Device Rule
- **Gap:** `barra-de-qualidade.md` Rule 4 and `AGENTS.md` mandate: *"nota >= 7 exige medição real de FPS p95 em GPU de aparelho médio (Galaxy A54 / iPhone 12) — nunca extrapolar resultado de SwiftShader"*, and M0 Gate requires 5 external playtesters + rival on/off human feel test.
- **Conflict:** `SPEC.md` §3 M0 step 6 targets `>= 8.0` via independent reviewer audit while §1.3 notes no Galaxy A54 / iPhone 12 is present locally.
- **Required Fix:** Clarify explicitly in `SPEC.md` that headless Chrome (`--native-gl` desktop GPU and SwiftShader) metrics are recorded strictly as proxy diagnostics with environment declared (never extrapolated as mobile GPU `>= 7.0`), and explicitly separate automated/visual code gate readiness from the physical Galaxy A54 / iPhone 12 60 fps + thermal + 5-tester human gate required before declaring M0 hardware-closed.

### 5. `__FLOWSTATE_DEBUG__`, 15 fps Stepped Animation & Zero-Alloc Retry Parity Gaps
- **Gap:** `arara-game.ts:404-441` exposes a smaller `__FLOWSTATE_DEBUG__` API than `game-app.ts` (missing `setQuality`, `setSteppedAnimation`, `getSceneInfo`, `getColdStartMs`, `tap`/`hold` in `triggerGesture`, and `coins`/`styleRank`/`comboCount`/`modality` in `getSnapshot()`). Also, `AraraAthlete` / `arara-view.ts` currently lack the `steppedAnimation15Fps` toggle (`contracts.ts` / `art-bible.md`).
- **Risk:** `visual-qa.mjs` cannot deterministically drive QTEs, combos, M1–M2 zone transitions, or stepped 15 fps captures without extending `__FLOWSTATE_DEBUG__`. Additionally, `SPEC.md` mentions 1-tap instant retry without explicitly forbidding Three.js geometry/material/texture reallocation on retry and without specifying `"Quase"` PB comparison + `DeathCause` PT-BR tips in `arara-game.ts`.
- **Required Fix:** Specify the extended `__FLOWSTATE_DEBUG__` contract, `steppedAnimation15Fps` parity in `AraraAthlete`/Settings, `"Quase"` PB + `DeathCause` PT-BR UI wiring, and zero-reallocation instant retry (`< 1 s` target, in-memory state reset only).

### 6. Missing M3 Monetization & Design Invariants (`ROADMAP.md` & `04-economy-and-liveops.md`)
- **Gap:**
  1. `ROADMAP.md` M3 requires **"Um recurso, dois usos (avaliar)"** (evaluating Flow spent on revive vs boost/perk, registering the anti-P2W decision before implementation) — omitted from `SPEC.md`.
  2. `04-economy-and-liveops.md` requires **`starter_pack` blocked in the first minute** AND until first goal (D1/D2) is completed (`SPEC.md` omits the first-minute rule), and **rewarded ads preloaded with `<= 2 s` timeout/abandonment guard** (`atraso > 2 s = abandono`).
- **Required Fix:** Add these invariants and corresponding Vitest assertions to M3 `meta/` and `monetization/`.

### 7. Native Capacitor Packaging & Ad/IAP SDK Ambiguity (`game/android/`, `game/ios/`, `package.json`)
- **Gap:**
  1. **iPad Portrait Lock:** `game/ios/App/App/Info.plist:57-63` (`UISupportedInterfaceOrientations~ipad`) currently allows landscape orientations, contradicting the portrait one-handed contract; `SPEC.md` M4 only checks iPhone orientations.
  2. **Android Release ProGuard:** `game/android/app/build.gradle:20` has `minifyEnabled false` in `release`, yet `SPEC.md` relies on `proguard-rules.pro` rules for M4 release readiness.
  3. **SDK Plugin vs Crash Risk:** `SPEC.md` §3 M4 adds `AD_ID` / `SKAdNetworkItems` while §2.7 treats external keys as optional. Installing third-party AdMob/mediation plugins in `package.json` without `APPLICATION_ID` in `AndroidManifest.xml`/`Info.plist` crashes native apps at startup. `SPEC.md` must explicitly state whether M4 uses Capacitor core plugins + configurable JS/bridge-ready adapters (safe without keys) or mediation SDKs with safe test/disabled-by-default native configuration.
  4. **Windows `cap sync` & Native Bundle Budget:** `package.json` only has `cap:sync:android` (no `cap:sync:ios`), and `verify-bundle-budget.mjs` only checks `game/dist/` (~2 MB), not native wrapper/asset totals against the `<= 150 MB` app ceiling. Clarify Windows-safe `cap sync` behavior and extend `validate-native.mjs` / `budget` checks accordingly.

### 8. Missing Required Documentation Sync (`AGENTS.md` & `02-modalities-spec.md`)
- **Gap:** `AGENTS.md` requires updating all affected docs in the same PR, and `02-modalities-spec.md` states *"Expandir cada uma com TEMPLATE-modality.md quando o marco dela chegar"*. `SPEC.md` omits updating `docs/01-gdd/modalities/parkour.md`, adding `skate.md`/`surf.md`/`snowboard.md`, and updating `docs/03-architecture/system-architecture.md`, `docs/04-production/scope-matrix.md`, and `ROADMAP.md` gate status alongside `changelog.md` and `docs/DEPENDENCIES.md`.

### 9. Underspecified Headless 4-Zone End-to-End Acceptance Test (`ORIGINAL_REQUEST.md`)
- **Gap:** `SPEC.md` §3 M2 mentions a headless 4-zone cycle test, but does not explicitly require testing **both QTE success and QTE failure/timeout (non-lethality)**, **open combo cash-in AND bail/stumble (banked Flow preserved, unbanked cleared)**, **fair death (`DeathCause` PT-BR)**, and **1-tap instant retry** across all 4 zones in a single automated Vitest integration test.
