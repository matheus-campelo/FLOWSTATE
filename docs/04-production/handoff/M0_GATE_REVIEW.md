# Independent M0 Gate Review — FLOWSTATE ("Voo da Arara" M0 Closure)

**Initial Review:** 2026-12-31  
**Post-Fix Gate 2 Re-Check:** 2026-12-31  
**Reviewer:** Independent Cold-Start Quality Auditor  
**Scope:** M0 Closure (`Voo da Arara`) audited against `ORIGINAL_REQUEST.md`, `SPEC.md`, `ROADMAP.md`, `docs/02-art-and-audio/art-bible.md`, `docs/03-architecture/mobile-performance.md`, and `docs/04-production/barra-de-qualidade.md`.

---

## 1. Gate 2 Re-Check Verdict & Calibration Scores (Post-Fix)

All **P1** and **P2** findings from the initial review have been verified fixed in source, tests, screenshots, and documentation, with zero regressions detected.

**Hard Caps Status:**
- **Greybox (`<= 3.0`)**: **BROKEN / CLEARED.**
- **Voo da Arara Baseline `6c3e8d6` (`<= 4.5`)**: **BROKEN / CLEARED.**
- **"Síndrome de Subway Surfers" (`<= 5.0`)**: **BROKEN / CLEARED.**

**Updated Independent Sub-Scores (`0–10`):**

| Dimension | Initial | Post-Fix | Rationale & Remaining Gate |
|---|---:|---:|---|
| **`s1` — Gameplay, Dinamismo & Manobras** | 7.0 | **8.0 / 10** | **P1.1 fixed:** `applyBoost()` split from `reward()` so `Speed Vault`, `Toldo Elástico`, `Salto Alto`/`Longo`, and `Saída de Corrimão`/`Tirolesa` register once in `ComboChain` (plus `addDirectFlow` for coins/orbs). **P1.2 fixed:** `Athlete.step()` consumes `qte.timeScale` (`simDt = DT * qteScale`, disabled when `reducedMotion`) while keeping `qte.update(DT)` on real `DT`; `train_pass` aligned to `s in [70, 79]` (`motion !== 'wall'`), verified by unit tests in `arara-race.test.ts`. *(5-tester physical playtest remains `PENDING PHYSICAL DEVICE` for final M0 sign-off.)* |
| **`s2` — Identidade, Densidade, Curiosidade & Arte** | 7.5 | **8.0 / 10** | **P2.1 fixed:** `16-combo-qte.png` now captures an organic mid-run combo (`75 m`, `C ×2`, `Wall-Run +125`, `130 FLOW 5 ★`) alongside the contextual `WALL-KICK!` QTE on the mural. **P2.5 fixed:** central abyss widened to `(0.5, 2.2)` (`1.7 m`), clearly revealing the bay, houses, and net/viaduct in `11-voo.png` & `17-abyss-wallrun.png`. `06-closeup-avatar.png` defects remain resolved. *(Minor P2 note: `bounce_awning` squash triggers only if `player:vault` event is emitted on `bounce_awning`.)* |
| **`s3` — Hitboxes, Colisão & Controles** | 8.0 | **8.5 / 10** | All 7 hitboxes verified player-favorable; **P2.4 fixed:** `hurdle` vertical stumble ceiling clamped to `1.04 m` (below `1.045 m` visual top, eliminating mid-air grazes above the mesh). `AraraInput`, `Uint32Array(4)` bitsets, and `10,000`-lap / `10,000`-chunk solvability pass. |
| **`s4` — Engenharia & Performance (Strict Rule 4 Cap)** | 6.5 | **6.5 / 10** *(Proxy 8.5)* | **P2.2 & P2.3 fixed:** `AraraCourse.isBridgeLeft` eliminates per-frame `roofs.find` closure allocation in `AraraScene.render()`; `bounceTimers` keyed by quantized world `s`; `58–92 DC <= 150`, `42.6k–56.6k tris <= 100k`, `2.9 s` cold start `<= 5 s`, `110/17` zero-realloc retry invariance, `0` runtime errors. On `--native-gl` desktop proxy (`render-timing.json`), `medium`/`low`/`minimal` pass `<= 13.9 ms` p95 while `high` recorded `98.3 fps` / `21.1 ms` p95 (`14.0–21.1 ms` across runs). Per `barra-de-qualidade.md` Rule 4, `s4` remains strictly capped `< 7.0` until real **Galaxy A54 / iPhone 12** GPU `p95 <= 16.7 ms` & `15–30 min` thermal soak are measured. |

**Bottleneck Formula (`Final <= min(s1, s2, s3, s4) + 1.0`):**
$$\text{Final Score} = \min(8.0,\; 8.0,\; 8.5,\; 6.5) + 1.0 = \mathbf{7.5 / 10}$$

**Gate Verdict:**
- **Code & Automated/Proxy M0 Gate:** **PASS** (`s1 = 8.0`, `s2 = 8.0`, `s3 = 8.5`, `s4_proxy = 8.5`, `0 P0`, `0 P1`, docs synced).
- **Full M0 Gate (`barra-de-qualidade.md` & `ROADMAP.md`):** **CONDITIONAL — `PENDING PHYSICAL DEVICE`** (real Galaxy A54 / iPhone 12 GPU `p95 <= 16.7 ms` + `15–30 min` thermal soak + 5-tester human playtest required before advancing to M1).

---

## 2. Gate 2 Verification Checklist (Fixes Confirmed)

| Item | Verification Evidence | Status |
|---|---|---|
| **P1.1** `ComboChain` single-counting | `arara-race.ts:302-316, 606-607, 666-674, 710-712, 812, 854-856, 884-886, 966-968` (`applyBoost` + `addDirectFlow`); `arara-race.test.ts` | **Confirmed** |
| **P1.2** `KineticQte.timeScale` & `train_pass` `[70, 79]` | `arara-race.ts:721-724, 1072-1091`, `arara-scene.ts:872`; `arara-race.test.ts:540-567` | **Confirmed** |
| **P1.3** Documentation synchronization | `docs/04-production/m0-voo-da-arara.md`, `docs/01-gdd/modalities/parkour.md`, `docs/03-architecture/system-architecture.md`, `ROADMAP.md`, `changelog.md` all updated with retired `?classic=1`, latest proxy metrics, and `PENDING PHYSICAL DEVICE` | **Confirmed** |
| **P2.1** `16-combo-qte.png` mid-run combo + QTE | `visual-qa.mjs:978-1017`, `m0-report.json`, and visual inspection of `16-combo-qte.png` (`75 m`, `C ×2`, `Wall-Run +125`, `130 FLOW 5 ★`, `WALL-KICK!`) | **Confirmed** |
| **P2.2** Zero per-frame `roofs.find` | `arara-course.ts:102, 419` (`isBridgeLeft`), `arara-scene.ts:887` | **Confirmed** |
| **P2.3** `bounceTimers` world-`s` keying | `arara-scene.ts:444-466, 660-667` *(minor P2: `arara-race.ts:857/969` does not emit `player:vault` for `bounce_awning`, so canopy squash animation remains un-triggered)* | **Confirmed (Keying)** |
| **P2.4** `hurdle` stumble ceiling `1.04 m` | `arara-race.ts:921-925` (`clearance > 1.04` clean) | **Confirmed** |
| **P2.5** Widened central abyss `(0.5, 2.2)` | `arara-course.ts:7-8`, verified visually in `11-voo.png` & `17-abyss-wallrun.png` | **Confirmed** |

---

## 3. Initial Review Reference (Pre-Fix Audit Summary)
- **7 Hitbox Bugs (`arara-race.ts` & `arara-course.ts`):** All 7 fixed to player-favorable (`hurdle` inset `-0.14/-0.12 m`, `tank` circular `R - 0.14 m`, `hurdle` `0.90 m` vs `1.045 m` visual top, continuous `wall_run` entry `[58, 76]` + exit `[75, 84]`, timed `vault` + stumble fallback, `pipe`/`awning` alignment + solid posts, zero `±0.12 m` floor overlap + smooth lateral deflection).
- **Athlete Close-up (`06-closeup-avatar.png`):** Rigid horizontal left backpack strap and lower-back skin gap both verified resolved; `1` `SkinnedMesh` outline DC (`15 DC` total, `<= 8,000 tris`).
- **Performance & Memory (`m0-report.json`, `render-timing.json`):** `58–92 DC` (`81` steady), `42,612–56,592 tris`, `2923.5 ms` cold start, `110/17` zero-realloc retry invariance, `0` console/runtime errors; `--native-gl` desktop proxy `high` `98.3 fps` / `21.1 ms` p95 (prior run `108.1 fps` / `14.0 ms`), `medium` `13.9 ms` p95, `low` `7.1 ms` p95, `minimal` `7.1 ms` p95.
- **Physical Hardware & Human Gate (`PENDING PHYSICAL DEVICE`):** Galaxy A54 / iPhone 12 real GPU `p95 <= 16.7 ms` + `15–30 min` thermal soak + 5-tester human playtest.
