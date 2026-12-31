# FLOWSTATE — Pre-Edit Baseline Check

- **Timestamp**: 2026-12-31T01:05Z
- **Host OS**: Windows (`Microsoft Windows`, PowerShell 5.1)
- **Repository**: `c:\Users\mathe\Desktop\FLOWSTATE-main\FLOWSTATE` (HEAD `1fc768d`, clean working tree)
- **Mode**: Read-only pre-edit baseline check (no repository files modified; `git status -s` clean)
- **Runtime Toolchain**:
  - Node.js: `v22.13.1`
  - npm: `11.6.4`
  - Chrome (`CHROME_PATH`): `C:\Program Files\Google\Chrome\Application\chrome.exe` (`159.0.8154.113`)
  - `PATH` prepended with: `C:\Users\mathe\AppData\Local\ms-playwright-go\1.50.1;C:\Users\mathe\AppData\Roaming\npm`

---

## Summary Status

All 7 baseline checks executed and **PASSED** (exit code `0`) after `npm ci`:
- Typecheck, ESLint, Vitest (17 files / 94 tests), Vite production build, bundle budget check, headless visual QA (`visual-qa.mjs` with SwiftShader), and `--timing --native-gl` render timing benchmark all succeeded with 0 console/runtime errors.
- Note on `--timing --native-gl` frame budget (`<= 16.7 ms` p95): `medium`, `low`, and `minimal` tiers are **within budget** (`13.9 ms`, `7.2 ms`, `7.2 ms`), whereas `high` tier (MSAA 4x + Bloom + 1024 shadow map) measured **`frameMsP95 = 27.8 ms` (`withinFrameBudget: false`, `69.75 fps`)** even under Native GL.

---

## 1–5. Command Check Results (`game/`)

| # | Command | Exit | Duration / Summary | Details |
|---|---|---|---|---|
| 1 | `npm run typecheck` (`tsc --noEmit`) | `0` | Clean | Zero TypeScript errors. |
| 2 | `npm run lint` (`eslint .`) | `0` | Clean | Zero ESLint errors or warnings. |
| 3 | `npx vitest run` | `0` | `9.63s` (17 files, 94 tests) | **17 passed (17)** test files, **94 passed (94)** tests. |
| 4 | `npm run build` (`vite build`) | `0` | `1.99s`, 78 modules | Built `game/dist/`. One Vite chunk-size warning for `vendor-three-8E_yKg1g.js` (`628.72 kB` > 500 kB; gzip `181.11 kB`). |
| 5 | `npm run budget` (`node scripts/verify-bundle-budget.mjs`) | `0` | `1.943 MB` (`2,037,457 B`, 12 files) | Target `<= 100 MB`, Warn `> 130 MB`, Fail `> 160 MB`. Status: `OK: within target budget.` |

### Vitest Test Breakdown (17 files / 94 tests)
- `src/audio/sfx-synth.test.ts` — 4 tests (`52ms`)
- `src/render/quality-presets.test.ts` — 5 tests (`28ms`)
- `src/render/perf-monitor.test.ts` — 4 tests (`15ms`)
- `src/platform/mobile-platform.test.ts` — 6 tests (`24ms`)
- `src/track/track.test.ts` — 7 tests (`35ms`)
- `src/core/difficulty-curve.test.ts` — 4 tests (`13ms`)
- `src/core/input-buffer.test.ts` — 8 tests (`14ms`)
- `src/core/hfsm.test.ts` — 16 tests (`44ms`)
- `src/render/race-pipeline.test.ts` — 5 tests (`149ms`)
- `src/ui/ui.test.ts` — 9 tests (`239ms`)
- `src/core/event-bus.test.ts` — 4 tests (`11ms`)
- `src/core/fixed-loop.test.ts` — 4 tests (`5ms`)
- `src/track/solvability-simulator.test.ts` — 3 tests (`210ms`)
- `src/character/runner-avatar.test.ts` — 3 tests (`118ms`)
- `src/core/smoke.test.ts` — 1 test (`5ms`)
- `src/core/floating-origin.test.ts` — 1 test (`8ms`)
- `src/modes/parkour/arara-race.test.ts` — 10 tests (`7991ms`; includes `protege os seis primeiros segundos em mil sementes` `702ms` and `reproduz 10 mil voltas e ligações reais, de 12 a 24 m/s com bônus` `7218ms`)

### Build & Bundle Budget Breakdown (`game/dist/`, 12 files)
Vite build output (`vite v7.3.8`, 78 modules transformed):
- `dist/index.html`: `1.82 kB` (gzip `0.80 kB`)
- `dist/assets/index-B3oJusSd.css`: `24.38 kB` (gzip `5.85 kB`)
- `dist/assets/vendor-capacitor-CD7mHiJ5.js`: `13.18 kB` (gzip `4.86 kB`)
- `dist/assets/index-i62xGDBl.js`: `85.14 kB` (gzip `31.05 kB`)
- `dist/assets/game-app-x93Ww1ba.js`: `134.53 kB` (gzip `37.76 kB`)
- `dist/assets/vendor-three-8E_yKg1g.js`: `628.72 kB` (gzip `181.11 kB`) — triggers Vite `> 500 kB` chunk warning

`verify-bundle-budget.mjs` scan (`12 files`, total `1.943 MB` / `2,037,457 B`):
- `assets\vendor-three-8E_yKg1g.js`: `613.98 KB` (`628,716 B`)
- `arara\ui_capa.webp`: `404.98 KB` (`414,700 B`)
- `arara\env_baia.webp`: `360.67 KB` (`369,324 B`)
- `arara\env_mural.webp`: `288.04 KB` (`294,954 B`)
- `assets\game-app-x93Ww1ba.js`: `131.38 KB` (`134,530 B`)
- `assets\index-i62xGDBl.js`: `83.14 KB` (`85,135 B`)
- `arara\env_rio.hdr`: `67.01 KB` (`68,617 B`)
- `assets\index-B3oJusSd.css`: `23.80 KB` (`24,376 B`)
- `assets\vendor-capacitor-CD7mHiJ5.js`: `12.87 KB` (`13,181 B`)
- `arara\ui_veloz.woff`: `1.84 KB` (`1,880 B`)
- `index.html`: `1.78 KB` (`1,821 B`)
- `arara\ui_icon.svg`: `0.22 KB` (`223 B`)

---

## 6. Headless Visual QA (`node scripts/visual-qa.mjs`)

- **Exit Code**: `0` (`RESULT: PASS`)
- **Duration**: `48s`
- **Viewport**: `390×844`, `dpr=1`, `mobile=true`
- **Backend**: **SwiftShader** (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`)
- **Pristine "Before" Captures Copied To**: `C:\Users\mathe\.gemini\antigravity\scratch\teamwork\512f733e-d7bc-4b6c-a032-6d7eaff41d40\.agents\teamwork\orch_flowstate\baseline-qa\`

### Top-Level Metrics (`m0-report.json`, tier `high`)
- **Cold start**: `1841.80 ms` (`1841.8000000002794 ms`)
- **Draw calls**: `87` (budget `<= 150`)
- **Triangles**: `56,448` (budget `<= 600,000`)
- **FPS avg (SwiftShader capture run)**: `1.72` (`1.721017180499095`)
- **Frame p95 (SwiftShader capture run)**: `603.60 ms` (`603.5999999999995 ms`)
- **Heap used**: `30.91 MB` (`30.910249710083008 MB`)
- **Errors**: `console=0`, `exceptions=0`, `log=0`
- **Checks**: `zeroRuntimeErrors: true`, `metricsAvailable: true`, `drawCallsWithinBudget: true`, `trianglesWithinBudget: true`, `passed: true`

### Checkpoints (`m0-report.json`)
| Checkpoint | Draw Calls | Triangles | Distance (m) | Lateral X | Y | Speed (m/s) | Locomotion |
|---|---:|---:|---:|---:|---:|---:|---|
| `08-duelo.png` | 113 | 74,084 | 4.20 | 0.00 | 0.00 | 14.00 | `run` |
| `09-bifurcacao.png` | 93 | 60,228 | 55.30 | 4.00 | 0.26 | 14.00 | `run` |
| `10-mural.png` | 81 | 58,612 | 79.80 | 5.15 | 2.35 | 14.00 | `wall` |
| `11-voo.png` | 84 | 59,980 | 88.94 | 2.97 | 3.90 | 14.88 | `jump` |
| `12-arco.png` | 109 | 68,516 | 348.72 | 4.46 | 0.00 | 17.59 | `run` |
| `13-resultado.png` | 83 | 52,496 | 369.07 | 4.46 | 0.00 | 17.80 | `run` |
| `14-mercado.png` | 78 | 54,768 | 78.71 | -2.92 | -1.60 | 15.50 | `slide` |
| `15-marquise.png` | 68 | 57,016 | 93.74 | 4.00 | -2.71 | 12.95 | `run` |

### Quality Tier Switch Sweep (`m0-report.json`)
- `high`: `hdr=true`, `environmentReady=true`, `shadowSize=1024`, `bloom=true`, `antialias="MSAA 4x"`, `pixelRatio=1`, `textures=15`, `drawCalls=70`, `triangles=59,976`
- `medium`: `hdr=true`, `environmentReady=true`, `shadowSize=768`, `bloom=false`, `antialias="hardware"`, `pixelRatio=0.88`, `textures=13`, `drawCalls=68`, `triangles=59,974`
- `low`: `hdr=true`, `environmentReady=true`, `shadowSize=512`, `bloom=false`, `antialias="hardware"`, `pixelRatio=0.8`, `textures=13`, `drawCalls=60`, `triangles=45,604`
- `minimal`: `hdr=true`, `environmentReady=true`, `shadowSize=0`, `bloom=false`, `antialias="hardware"`, `pixelRatio=0.75`, `textures=11`, `drawCalls=31`, `triangles=35,540`
- `high` (restored): `textures=15`, `drawCalls=70`, `triangles=59,976` (no texture leak)

### Saved Artifacts in `baseline-qa/` (16 files from step 6 + `render-timing.json` from step 7)
`01-title-mobile.png` (`401,180 B`), `02-gameplay-run.png` (`345,712 B`), `03-gameplay-jump.png` (`313,016 B`), `04-gameplay-action.png` (`321,188 B`), `05-thumbnail-48px.png` (`6,213 B`), `06-closeup-avatar.png` (`350,814 B`), `07-gameover-poster.png` (`123,286 B`), `08-duelo.png` (`323,472 B`), `09-bifurcacao.png` (`362,502 B`), `10-mural.png` (`422,999 B`), `11-voo.png` (`340,776 B`), `12-arco.png` (`344,579 B`), `13-resultado.png` (`344,505 B`), `14-mercado.png` (`342,360 B`), `15-marquise.png` (`349,090 B`), `m0-report.json` (`5,335 B`), plus `render-timing.json`.

---

## 7. Render Timing Benchmark (`node scripts/visual-qa.mjs --timing --native-gl`)

- **Exit Code**: `0`
- **Report**: `game/qa-artifacts/render-timing.json` (also copied to `baseline-qa/render-timing.json`)
- **Timestamp**: `2026-12-31T01:05:26.882Z`
- **Backend**: `"browser default"` (Native GL via Chrome `159.0.8154.113` on Windows without SwiftShader flags)
- **Viewport**: `390×844`, `dpr=1`
- **Protocol**: Deterministic `startRun(42)`, `freeze(true)`, `stepSimulation(1)` across 39 frames (first 9 dropped -> `30` measured frames per tier)

| Tier | Frames | FPS | Frame p95 (ms) | `withinFrameBudget` (`<= 16.7 ms`) | Distance (m) | Draw Calls | Triangles | Graphics Config |
|---|---:|---:|---:|:---:|---:|---:|---:|---|
| `high` | 30 | `69.75` (`69.7512`) | `27.8` (`27.8000`) | `false` | `9.1` | `114` | `75,320` | `hdr=true`, `shadowSize=1024`, `bloom=true`, `MSAA 4x`, `dpr=1`, `textures=15` |
| `medium` | 30 | `123.56` (`123.5585`) | `13.9` (`13.9000`) | `true` | `9.1` | `112` | `75,318` | `hdr=true`, `shadowSize=768`, `bloom=false`, `hardware`, `dpr=0.88`, `textures=13` |
| `low` | 30 | `144.09` (`144.0922`) | `7.2` (`7.2000`) | `true` | `9.1` | `103` | `62,864` | `hdr=true`, `shadowSize=512`, `bloom=false`, `hardware`, `dpr=0.8`, `textures=13` |
| `minimal` | 30 | `144.23` (`144.2308`) | `7.2` (`7.2000`) | `true` | `9.1` | `46` | `43,408` | `hdr=true`, `shadowSize=0`, `bloom=false`, `hardware`, `dpr=0.75`, `textures=11` |

### Environment Comparison: SwiftShader vs Native GL
- **Default `visual-qa.mjs` (SwiftShader)**: Uses Chromium software WebGL (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`). Useful for deterministic CI screenshot/error/draw-call/triangle verification, **not** representative of real-device frame pacing (`1.72 fps`, `603.6 ms` p95 during capture).
- **`--timing --native-gl` (Browser Default / Native GL)**: Omits SwiftShader flags so headless Chrome uses the Windows desktop hardware GPU backend (`144 Hz` ceiling observed on `low`/`minimal`). Confirms `medium`/`low`/`minimal` meet `<= 16.7 ms` p95 on host GPU while `high` (`bloom=true`, `MSAA 4x`, `shadowSize=1024`) spikes to `27.8 ms` p95. Note: headless Windows desktop GPU is still stronger than a mid-tier reference phone (Galaxy A54 / iPhone 12), so mobile real-device profiling remains required for Gate M0/nota `>= 7`.
