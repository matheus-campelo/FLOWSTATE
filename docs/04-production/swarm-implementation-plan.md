# Plano de Implementação Ponta a Ponta — FLOWSTATE (via Swarm de Agentes)

Versão 1.1 — 29/12/2026 (atualizado com barra calibrada, QTEs cinéticos não-letais e combos de manobras estilo skate mobile). **Aprovado pelo Matheus** (decisões 1A, 2A, 3A, 4A + alinhamento completo `/grill-me` em 3 rodadas). Este documento consolida a estratégia de execução completa do **M0 ao Soft Launch (M4)** sobre a stack decidida na [ADR 0001](../03-architecture/adr/0001-engine-selection.md) (**Three.js + TypeScript estrito + Vite + Vitest + Capacitor Android/iOS**).

---

## 1. Contrato Final Consolidado (Decisões Aprovadas)

| Eixo | Decisão Fechada (29/12/2026) |
|---|---|
| **Cadência & PRs** | **Marco a marco (M0 → M4)** com parada obrigatória em cada gate humano/métrica (**1A**); **1 branch/PR focado por marco** (`feat/m0-parkour-prototype`, etc.) aberto automaticamente no GitHub (**4A**); **merge só com a palavra do Matheus**. |
| **Topologia do Swarm** | **Coordenador/Planejador:** `Gemini Neon (High)` · **Executores:** `Gemini Helium (High)` (máx. 2–3 em paralelo por onda, arquivos disjuntos, 1 build pesado por vez na VM) · **Revisor Independente Intermediário (M0–M3):** worker dedicado `Gemini Neon (High)` **sem `fork`** · **Auditoria Final Ponta a Ponta (M4):** `Gemini Neon (Extra / xhigh)` **sem `fork`**. |
| **Barra de Revisão** | Todo revisor independente aplica obrigatoriamente [barra-de-qualidade.md](barra-de-qualidade.md): **4 subnotas independentes** (incluindo identidade FLOWSTATE, dinamicismo de câmera/verticalidade/mundo vivo e vocabulário de manobras ativas encadeáveis), **Hard Caps** (`≤3,0` greybox/caixas lisas; `≤4,5` nível Voo da Arara `6c3e8d6`; **`≤5,0` "Síndrome de Subway Surfers"**), teto pelo gargalo **`min(subnotas) + 1,0`**, comparação direta com a arte conceitual e **CI verde como pré-requisito (0 pontos extras)**. Correção automática de **P0 e P1** (até 2 ciclos) mirando **nota ≥ 8,0/10 em todas as 4 dimensões** e defeitos residuais declarados antes de chamar o Matheus para revisar/mergear. |
| **Entrega & Preview Mobile** | `appId: "com.flowstate.runner"` (`FLOWSTATE`). **GitHub Pages via GitHub Actions** publicando também nas branches `feat/m*` (link HTTPS ao vivo no celular para o Matheus e os 5 testadores **antes** de aprovar o merge do PR) + `main` pós-merge; projetos Capacitor Android/iOS sincronizados + **APK debug** como artifact no CI. No M0, validação inicial via navegador (web build) antes de empacotar em aparelho físico. |
| **Assets & Áudio** | (**2A**) M0 100% procedural em Three.js (<5 MB, zero risco de licença); M1–M2 malhas estilizadas por pipeline reprodutível (`.glb` meshopt + cor por vértice/atlas KTX2) registradas em `docs/DEPENDENCIES.md`. **WebAudio 100% sintetizado/procedural** (SFX + haptics leves no M0; 4 stems sincronizados a 126 BPM no M1–M2) com API pronta para plugar `.ogg` depois. |
| **Deslocamento & Controles** | **Eixo X híbrido:** 3 faixas discretas em Parkour (`0,12 s`) e Skate (`0,14 s`) + carving contínuo em Surf (`0,18 s`) e Snowboard (`0,16 s`) sobre a mesma largura de pista. **Ativo no M0:** 4 swipes + **wall-run** em parede marcada (`hold` estende) + **vault automático**; `double-tap` estruturado mas inativo no M0 (entra no M1/M3). |
| **Câmera & Ritmo do M0** | **Câmera 3/4 média-alta** (leitura 3 faixas × 3 alturas + FOV dinâmico `60° → 72°`), **ciclos sawtooth** a cada 35–40 s com portal visual de "próximo distrito" (5 s de respiro) + **toggle de animação stepped ~15 fps** no menu de debug/presets do M0. |
| **Barra Visual & Protagonista** | **M0 em greybox estilizado Hi-Fi Rush:** Toon Shader 2–3 bandas (sombra índigo, nunca preto puro), contorno inverted hull com LOD já medido em draw calls (≤150), paleta urbana saturada, **moedas-guia (breadcrumb)** + recorde local. **Protagonista padrão:** jovem corredor/skatista urbano estilizado (Hi-Fi Rush / Jet Set Radio) — jaqueta saturada, fone over-ear grande (amarra com ON BEAT), tênis chunky e cabelo angular com movimento secundário de costas. |
| **M3 / SDKs (futuro ADR 0002)** | (**3A**) Wrappers agnósticos desde o início + adapters prontos para **Firebase (Remote Config/Crashlytics/Analytics) + GameAnalytics + AdMob/AppLovin MAX (Capacitor) + RevenueCat/Capacitor IAP** (modo mock/local para dev e testes). |

### Diagnóstico do Ambiente (VM de desenvolvimento — 29/12/2026)
- Repositório público `matheus-campelo/FLOWSTATE` (`main` default) com `gh` CLI autenticado.
- Ferramental pré-instalado: **Node v22.23.5**, **npm 12.2.2**, **Java + Gradle**, **Android SDK** (`/opt/android-sdk` com `platforms` android-34/35/36 e `build-tools` 33.0.2/34.0.0/35.0.0), **Google Chrome** e **4 vCPUs / 15 GB RAM** (+ 8 GB swap).
- **`git-lfs` não está instalado** na VM — será instalado no setup da Fase 0 antes de qualquer asset binário (`.glb`, `.ktx2`, `.ogg`, `.png`, `.mp4`).

---

## 2. Topologia do Swarm e Regras Operacionais

```mermaid
flowchart TD
    User["Matheus (Aprovação de Gates, Visual e Merges)"]
    Coord["Coordenador / Planejador\n(Gemini Neon High)"]

    subgraph Wave["Onda Ativa (máx. 2-3 Helium High | arquivos disjuntos)"]
        W1["Executor A\n(Helium High)\nDomínio X"]
        W2["Executor B\n(Helium High)\nDomínio Y"]
        W3["Executor C\n(Helium High)\nDomínio Z"]
    end

    CI["CI & Verificação Serializada\n(tsc + lint + vitest + 10k chunks + bundle + Playwright)"]
    RevInt["Revisor Intermediário M0-M3\n(Gemini Neon High)\nContexto limpo (sem fork)"]
    RevFinal["Auditor Final End-to-End M4\n(Gemini Neon Extra / xhigh)\nContexto limpo (sem fork)"]

    User -->|"Aprova plano / Gate"| Coord
    Coord -->|"1. Trava contratos TS\n2. Publica briefs autocontidos"| W1 & W2 & W3
    W1 & W2 & W3 -->|"Entrega código + testes + docs"| Coord
    Coord -->|"3. Integra, roda CI (1 build por vez)\n4. swarm kill workers concluídos"| CI
    CI -->|"CI verde + prints + métricas"| RevInt
    CI -->|"No encerramento (M4)"| RevFinal
    RevInt -->|"Nota honesta + P0/P1/P2"| Coord
    RevFinal -->|"Auditoria global + Nota final"| Coord
    Coord -->|"Se P0/P1 ou nota < 8,0:\nonda corretiva (máx. 2 ciclos)"| Wave
    Coord -->|"Se aprovado (nota >= 8,0):\nPR + link Pages + APK"| User
```

### Guardrails Inegociáveis do Swarm
1. **Descoberta dinâmica de modelos:** Na inicialização do swarm, o coordenador executa `swarm(action: "models", all: true)` para capturar os identificadores exatos de `Gemini Neon (High)`, `Gemini Helium (High)` e `Gemini Neon (Extra / xhigh)`.
2. **Proteção da VM (4 vCPUs / 15 GB RAM — lição #6 de [licoes-broommates.md](licoes-broommates.md)):** Máximo de **2–3 executores `Helium High` ativos simultaneamente** por onda; workers concluídos são encerrados via `swarm kill` antes da onda seguinte. Builds/testes pesados (`vite build`, `gradlew assembleDebug`, Playwright, simulador 10k chunks) rodam **um de cada vez**.
3. **Um dono por sistema/arquivo (lição #5):** O `Neon High` publica interfaces em `game/src/core/contracts.ts` antes de abrir a onda. Cada brief define `OWNED PATHS` (escrita permitida) e `READ-ONLY PATHS` — dois executores nunca editam o mesmo arquivo.
4. **Independência real e régua calibrada na revisão:** Tanto o revisor intermediário (`Neon High`, M0–M3) quanto o auditor final (`Neon Extra / xhigh`, M4) são sempre criados **do zero (sem `fork`)**, recebendo obrigatoriamente [barra-de-qualidade.md](barra-de-qualidade.md) no prompt junto com o contrato do projeto, diff/arquivos, saídas reais de CI/benchmarks, prints/close-ups e arte conceitual para comparação direta lado a lado. Todo parecer deve emitir **4 subnotas independentes** (cobrando explicitamente identidade própria FLOWSTATE, dinamicismo de câmera/verticalidade/eventos de mundo e manobras ativas encadeáveis), respeitar os **Hard Caps** (`≤3,0` greybox; `≤4,5` nível Voo da Arara `6c3e8d6`; **`≤5,0` "Síndrome de Subway Surfers"**), aplicar o teto **`min(subnotas) + 1,0`** e tratar **CI verde como pré-requisito (0 pontos extras)**.
5. **Teto anti-iteração infinita (lição #7):** Se a revisão apontar P0/P1 ou nota < 8,0, o `Neon High` abre no máximo **2 ondas corretivas**. Persistindo o bloqueio, escala decisão estrutural ao Matheus (ou aciona o critério de escape da [ADR 0001](../03-architecture/adr/0001-engine-selection.md) no M0).
6. **Proibição de regressão de base (lição #13):** Nunca construir o próximo marco sobre uma base já superada ou com o gate anterior aberto (ex.: o M1 só nasce após elevar o Voo da Arara de `4 → ≥8` e unificar a base ativa — proibido evoluir M1 sobre o `WorldRenderer` 3-faixas Nota 2).

---

## 3. Arquitetura Alvo (`game/`)

Alinhada à [system-architecture.md](../03-architecture/system-architecture.md). Todo o núcleo de gameplay e economia nasce **agnóstico de engine** (sem importar `three` ou `@capacitor/*` em `core/`, `track/`, `modes/`, `meta/`, `monetization/`, `analytics/`), preservando o critério de escape para Unity da [ADR 0001](../03-architecture/adr/0001-engine-selection.md):

```text
FLOWSTATE/
├── .github/workflows/
│   ├── ci.yml                         # CI desde o dia 1 (typecheck, lint, vitest, 10k chunks, bundle gate)
│   ├── pages.yml                      # Deploy GitHub Pages para feat/m* (pré-merge) e main (pós-merge)
│   └── android-debug.yml              # Build Capacitor Android APK debug como artifact do CI
├── docs/
│   ├── DEPENDENCIES.md                # Registro obrigatório de licenças e proveniência (libs + assets)
│   ├── 01-gdd/modalities/             # Specs expandidas (parkour, skate, surf, snowboard)
│   ├── 03-architecture/adr/           # ADR 0002 (fornecedores M3)
│   └── 04-production/
│       ├── swarm-implementation-plan.md
│       └── aso-package/               # Metadados ASO PT-BR/EN, roteiros de ícone/criativos (M4)
├── raw-assets/                        # Fontes fora do build (.blend, scripts geradores, áudio bruto)
└── game/
    ├── package.json / tsconfig.json / vite.config.ts / vitest.config.ts / eslint.config.js
    ├── capacitor.config.ts            # appId: "com.flowstate.runner", appName: "FLOWSTATE"
    ├── android/ & ios/                # Projetos nativos Capacitor
    ├── scripts/
    │   ├── verify-bundle-budget.mjs   # Gate CI: alerta >130 MB, bloqueio >160 MB (meta ≤100 MB)
    │   ├── visual-qa.mjs              # Playwright 390x844: câmeras-régua, close-ups, 48px, draw calls
    │   └── record-clip-15s.mjs        # Captura determinística 9:16 de 15s (M2)
    └── src/
        ├── core/          # FixedLoop 60Hz, HFSM 2 camadas, Blackboard, EventBus, InputBuffer (160-180ms),
        │                  # Coyote (100ms), SoftStumble (<0,18m), HitStop (40-50ms), FloatingOrigin (1000m),
        │                  # StyleRank (D->S+), SawtoothDifficulty, OnBeat (+25%), RunDigest, RemoteConfig
        ├── track/         # ObjectPool zero-GC (pré-aquecimento 1-2 obj/frame), Solvability, ChunkStreamer,
        │                  # BiomeTransitionController, simulador CI 60Hz × 10k chunks/esporte
        ├── modes/         # parkour/ | skate/ | surf/ | snowboard/ (MovementProfile + chunks + regras)
        ├── render/        # Three.js WebGL2: ToonShader Hi-Fi Rush (2-3 bandas + sombra colorida + halftone
        │                  # inline + rim light), InvertedHullOutline + LOD, BlobShadow, BandedSky + Fog,
        │                  # DynamicCamera (FOV 60->72°, Dutch 4-8°), AdaptiveQualityTiers (Ultra->Minimal)
        ├── character/     # Avatar jovem urbano estilizado (5-8k tris), fone over-ear, cabelo angular,
        │                  # equipamento morfável (0,8-1,5k tris), stepped ~15 fps, squash & stretch, VFX pool
        ├── audio/         # WebAudio sintetizado 126 BPM vertical layering (bateria+baixo + 4 stems quantizados),
        │                  # ComboIntensity (0-1), beat callbacks, SFX pitch-varied (máx. 16-24 vozes),
        │                  # interface plugável para .ogg futuro
        ├── ui/            # UI HQ quadrinhos, HUD retrato one-handed, FTUE <5s, pôster resultado,
        │                  # garagem, loja, missões, passe 28d, Daily Triathlon, consentimento/ATT (menu 30 fps)
        ├── meta/          # Save offline-first encriptado + outbox delta sync, 3 missões -> mult 1x-30x,
        │                  # garagem (4 equips + 4 power-ups), Daily Triathlon (seed/ligas 30p), passe 28d
        ├── monetization/  # IAdsProvider / IIapProvider, Rewarded opt-in (teto 2-3/sessão),
        │                  # Intersticial bloqueado D0-D2 e zerado pós-IAP, IAP cosmético/remove-ads
        ├── analytics/     # IAnalyticsProvider, eventos de telemetry-plan.md, A/B determinístico, crash
        ├── platform/      # Capacitor wrappers (Haptics, Orientation, StatusBar, SplashScreen, ATT, Review)
        └── i18n/          # PT-BR e EN (M4)
```

---

## 4. Execução por Marcos (M0 → M4)

### Fase 0 — Fundação, Contratos e CI (Pré-M0)
- **Onda 0.1 (`infra-ci` — `Helium High` + contratos pelo `Neon High`):**
  - Instalar `git-lfs` na VM; inicializar `game/` com Vite + TypeScript estrito (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + Three.js + Vitest + ESLint + Capacitor.
  - Criar `.github/workflows/ci.yml` (`typecheck`, `lint`, `vitest`, `test:solvability`, `build` + `verify-bundle-budget.mjs`), `.github/workflows/pages.yml` (deploy automático em `feat/m*` e `main` com base path correto para preview mobile HTTPS) e `.github/workflows/android-debug.yml` (build Capacitor APK debug como artifact).
  - Criar `docs/DEPENDENCIES.md` inicial e `game/src/core/contracts.ts` com todos os tipos e interfaces wrapper (`ModalityId`, `LocomotionId`, `GestureType`, `MovementProfile`, `ChunkDescriptor`, `PerformanceTier`, `RunDigest`, `IAdsProvider`, `IIapProvider`, `IAnalyticsProvider`, `IBackendProvider`, `IHapticsProvider`, `IAudioStemSource`).

---

### Marco M0 — Protótipo Parkour Jogável (Greybox Estilizado Hi-Fi Rush)
**Branch/PR:** `feat/m0-parkour-prototype`

- **Onda M0.1 (3 workers `Helium High` em paralelo, diretórios disjuntos):**
  1. **`core-sim` (`game/src/core/**`):**
     - `fixed-loop.ts` (passo fixo 60 Hz, clamp anti-spiral, zero alocação).
     - `input-buffer.ts` (4 swipes + tap + hold calibrados para polegar no terço inferior em retrato + teclado dev; `double-tap` estruturado porém inativo no M0; ring buffer pré-alocado; **input buffer 170 ms**, **coyote time 100 ms** em `dt`).
     - `hfsm.ts` + `blackboard.ts` + `event-bus.ts` (HFSM 2 camadas, **soft stumble** <0,18 m com 2ª raspagem em 3 s = morte, **hit-stop** 45 ms em `dt`).
     - `floating-origin.ts` (rebasing a cada `1000 m`).
     - `difficulty-curve.ts` (ciclos **sawtooth** de 35–40 s com portal visual de "próximo distrito" e 5 s de respiro).
  2. **`track-gen` (`game/src/track/**` + `game/src/modes/parkour/**`):**
     - `object-pool.ts` zero-GC com pré-aquecimento fatiado (`1–2 obj/frame`).
     - `solvability.ts`: $t_{\text{air}} = \frac{2 v_y}{g}$, $H_{\max} = \frac{v_y^2}{2g}$, $G_{\max}(v) = \max(2.0,\; 0.72 \cdot v \cdot t_{\text{air}} - L_p)$, $S_{\min}(v) = v \cdot (t_{\text{react}} + t_{\text{lane}})$ ($t_{\text{react}} \in [0.22, 0.25]\text{ s}$) e interseção não-nula de máscaras de 3 faixas.
     - `parkour-profile.ts` (3 faixas discretas `0,12 s`, salto + vault automático, slide/fast-fall, wall-run com hold) + 12–16 chunks curados com **moedas-guia (breadcrumb)** e leitura por geometria/listras/setas além de cor.
     - `chunk-streamer.ts` determinístico (seed) + **`solvability-simulator.ts`** (CI 60 Hz × **10.000 combinações** em velocidades mín/média/máx).
  3. **`render-toon` (`game/src/render/**` + `game/src/character/**` + `game/src/audio/**`):**
     - `toon-material.ts` (WebGL2 GLSL 2–3 bandas N·L + sombra colorida índigo + rim light; paleta urbana saturada).
     - `outline-pass.ts` (contorno **inverted hull** com normais suavizadas + LOD por distância em personagem e obstáculos críticos).
     - `quality-presets.ts` + `perf-monitor.ts` (tiers `Ultra → Minimal`, render scale `1.0 → 0.75`, downgrade imediato + histerese 30–60 s; métricas FPS/p95/draw calls/tris/heap em ring buffer).
     - `camera-rig.ts` (**câmera 3/4 média-alta**, leitura 3×3 + FOV dinâmico `60° → 72°`).
     - `runner-avatar.ts` (jovem corredor/skatista urbano estilizado: jaqueta saturada, fone over-ear grande, tênis chunky, cabelo angular com movimento secundário + sombra blob/decal + squash & stretch + **toggle de animação stepped ~15 fps**).
     - `sfx-synth.ts` (WebAudio 100% sintetizado para salto, vault, wall-run, slide, moeda, stumble, queda e portal de distrito).
- **Onda M0.2 (2 workers `Helium High` em paralelo):**
  1. **`ui-hud` (`game/src/ui/**`):** FTUE já na pista (1 toque inicia em <5 s), HUD retrato mínimo (distância, moedas, recorde local, velocidade, indicador de stumble), tela de morte justa declarando a causa + botão gigante **"DE NOVO"** em 1 toque, seletor de presets + toggle **stepped 15 fps** e overlay de benchmark técnico.
  2. **`infra-cap` (`game/capacitor.config.ts`, `game/src/platform/**`, `docs/01-gdd/modalities/parkour.md`):** Capacitor (`com.flowstate.runner`), projetos `android/` e `ios/`, trava retrato, haptics leves, verificação do build **APK Debug** via Gradle na VM, e spec expandida de Parkour via [TEMPLATE-modality.md](../templates/TEMPLATE-modality.md).
- **Onda M0.3 (QA Visual + Revisão Independente `Neon High` sem `fork`):**
  - Playwright mobile (`390×844`) valida zero erros, draw calls ≤150, tris, prints antes/depois, close-ups do avatar/fone/cabelo/obstáculos, thumbnail 48×48 px e estabilidade de heap.
  - Revisor `Neon High` (contexto limpo) aplica obrigatoriamente [barra-de-qualidade.md](barra-de-qualidade.md) (4 subnotas, Hard Caps `≤3,0` / `≤4,5` / `≤5,0` anti-Subway Surfers, teto `min(subnotas) + 1,0`, comparação direta com a arte conceitual; CI verde = 0 pontos extras) e lista P0/P1/P2. Correção automática de P0 e P1 (até 2 ciclos) mirando **≥ 8,0/10 em todas as 4 dimensões**.
  - PR aberto automaticamente com link **GitHub Pages HTTPS** da branch `feat/m0-parkour-prototype` + artifact do APK debug.
- **Estado M0 calibrado pelo Matheus (29/12/2026) & Onda de Elevação M0 (`4 → ≥ 8`):** o M0 inicial (`63bc915`) foi ancorado em **Nota 2/10** e o [Voo da Arara](m0-voo-da-arara.md) (`6c3e8d6`) em **Nota 4/10**, com os direcionamentos diretos de sair da *"Síndrome de Subway Surfers"* e adicionar **QTEs cinéticos** e **combos de manobras (na pegada skate mobile de iPhone)**. Antes de abrir o M1, executar o backlog priorizado (`4 → 6 → 8`) de [barra-de-qualidade.md](barra-de-qualidade.md): corrigir as 7 falhas de hitbox para *player-favorable*, quebrar o Hard Cap `≤ 5,0` transformando a cidade em playground cinético com **cadeia inicial de combos de parkour** (*speed vault* com timing → *wall-run* encadeável + *wall-kick* diagonal com janela visual → toldo elástico/corrimão → manobras aéreas → *landing roll / dive-to-slide boost*, mantendo cadeia aberta com multiplicador `×1 → ×2 → ×3...` e *cash-in* no pouso limpo vs. quebra no *bail/stumble*), introduzir os **primeiros QTEs cinéticos não-letais** em setpieces de ápice (passagem sobre o trem, saída do mural, salto sobre o abismo e atalhos/ultrapassagens — gesto curto diegético em retrato com câmera dinâmica, *hit-stop* curto e *slow-mo* leve opcional; **nunca mata por erro**), entregar **dinamismo** (verticalidade real com abismo central e degraus de telhado, câmera reativa com *banking*/abertura no vazio, *hit-stop*/*speed lines*/rastros de tinta, eventos vivos da cidade) e **identidade inconfundível de FLOWSTATE** (teste dos 2 s sem logo, arte de rua guiando gameplay, poses acrobáticas estilizadas e pulsação diegética), validar 60 FPS reais em GPU de celular e unificar a base aposentando o corredor 3-faixas legado `WorldRenderer`.
- **Gate M0 (Humano):** Playtest com 5 pessoas sem tutorial (≥3 entendem em 5 s, morte justa, pedem "de novo"), revisão independente **≥ 8,0 em todas as 4 dimensões** de [barra-de-qualidade.md](barra-de-qualidade.md) (superando o Hard Cap `≤ 5,0` anti-Subway Surfers) e validação real em aparelho nativo (60 fps p95 ≤16,7 ms, sustentado ≤11 ms, abertura ≤5 s).
- **Critério de Escape ([ADR 0001](../03-architecture/adr/0001-engine-selection.md)):** Falha após 2 iterações de tuning → migrar para Unity 6 LTS antes do M1 aproveitando os módulos engine-agnostic.

---

### Marco M1 — Skate + Primeira Transição + Look Hi-Fi Rush Cidade/Orla
**Branch/PR:** `feat/m1-skate-transition` *(bloqueado até Gate M0 fechado)*

- **Pré-condição arquitetural obrigatória (lição #13):** O M1 **só nasce após elevar o Voo da Arara de `4 → ≥ 8/10` e unificar a base ativa** (`AraraScene` / `AraraRace` / `RacePipeline`). É **proibido** desenvolver M1 sobre o `GameApp`/`WorldRenderer` 3-faixas Nota 2.
- **Pré-gate visual:** Aprovação pelo Matheus das cenas-régua (prints + close-ups + comparação com arte conceitual) de **Urbano (Parkour)** e **Orla/Ladeira (Skate)** contra a [art-bible.md](../02-art-and-audio/art-bible.md).
- **Onda M1.1 (3 workers `Helium High` em paralelo — sobre a base unificada do Voo da Arara):**
  1. **`modes-skate` (`game/src/modes/skate/**`, `docs/01-gdd/modalities/skate.md`):** protagoniza o **sistema completo de combos de manobras estilo skate mobile de iPhone** (*True Skate* / *Touchgrind Skate* / estilo *THPS* adaptado para 1 mão em retrato): hold carrega *ollie* / *big air* em rampa; flicks/swipes direcionais no ar executam manobras distintas (*kickflip, heelflip, shuvit, grab, spin*); **elos de continuidade** mantêm o combo aberto no chão/corrimão (*grind* magnético em corrimão, *manual / nose-manual* via swipe baixo e *revert* na aterrissagem); **cadeia aberta & *cash-in* (risco × recompensa)** empilha nomes e multiplicador (`×1 → ×2 → ×3...`), banca em Flow/velocidade/Style Rank no pouso limpo e quebra o combo não bancado em pouso torto/*bail/stumble*; 12–16 chunks curados + simulador CI **20.000 combinações** (10k Parkour + 10k Skate).
  2. **`track-transition` (`game/src/track/transition-controller.ts`, `game/src/core/style-rank.ts`):** Pré-aquecimento fatiado (~15 s antes do portal, 1–2 obj/frame, <1 ms/frame); chunk coreografado **Parkour → Skate** (~5 s: outdoor rompível **"CRASH!"** → rampa → skate monta sem parar) com **QTE cinético coreografado (não-letal)** em retrato (swipe direcional / tap rítmico / hold-release + câmera dinâmica + *hit-stop* 45 ms + *slow-mo* leve opcional), replicável também em setpieces/atalhos da ladeira. **Nunca mata por erro** (falhar entrega linha padrão/lenta; acertar dispara explosão de Flow/velocidade, anima manobra assinatura e estende o combo aberto); **1,2 s invulnerabilidade + 5–8 s ambientação segura**. Primeira transição em **<30 s**; ciclo regular 35–45 s. **Style Rank `D→C→B→A→S→S+`** (1× a 8×; near-miss <0,35 m) alimentado pelo *cash-in* de combos.
  3. **`render-art` (`game/src/render/**`, `game/src/character/**`):** Halftone/hatching procedural inline (sem pós fullscreen), céu em bandas + névoa interpolada (Urbano ↔ Orla pôr do sol rosa/magenta/sombra roxa), assets dentro de [asset-budget.md](../02-art-and-audio/asset-budget.md) (personagem 5–8k tris, skate 800–1,5k tris, obstáculos 300–1,2k tris), `vfx-pool.ts` (faíscas de grind, linhas de ação, estrelas de queda cômica, onomatopeia `"CRASH!"`).
- **Onda M1.2 (2 workers `Helium High`):**
  1. **`audio-rhythm` (`game/src/audio/**`):** Engine **WebAudio sintetizado a 126 BPM** com API plugável para `.ogg` futuro: vertical layering (bateria+baixo contínuos + stems `parkour` funk-rock e `skate` punk-synth com crossfade quantizado no compasso), `ComboIntensity` (0–1), beat callbacks → pulso emissivo (incluindo fone over-ear do avatar) + **ON BEAT +25%** (sem punir quem joga sem fone), máx. 16–24 vozes.
  2. **`ui-hud` (`game/src/ui/**`):** Selo HQ de Style Rank, barra/ticker de **cadeia aberta de combo + *cash-in*** (nomes empilhados, multiplicador `×1 → ×2 → ×3...` e feedback de *cash-in* vs. *bail*), prompts diegéticos de **QTE cinético** legíveis em retrato, pop-up `ON BEAT +25%`, banner de transição perfeita e indicador de near-miss.
- **Onda M1.3 (QA Visual + Revisão Independente `Neon High` sem `fork`):** Prints antes/depois mesmas câmeras, close-ups de junção personagem/skate, thumbnail 48×48 px, comparação direta com arte conceitual e revisão pela régua calibrada de [barra-de-qualidade.md](barra-de-qualidade.md) (4 subnotas + Hard Caps `≤3,0` / `≤4,5` / `≤5,0` anti-Subway Surfers), correção P0/P1 até ≥8,0/10 em todas as 4 dimensões, PR + preview Pages.
- **Gate M1:** Look aprovado + jogadores percebem a troca Parkour→Skate (com QTE) e o sistema de combos de skate (risco × recompensa no *cash-in*) como pontos altos sem confusão de controle.

---

### Marco M2 — Surf + Snowboard (Ciclo Completo 4 Zonas) + Clip de 15s
**Branch/PR:** `feat/m2-surf-snowboard-slice`

- **Pré-gate visual:** Aprovação de cenas-régua **Costa (Surf)** e **Alpino (Snowboard)**.
- **Onda M2.1 (3 workers `Helium High` em paralelo):**
  1. **`modes-surf` (`game/src/modes/surf/**`, `docs/01-gdd/modalities/surf.md`):** **Carving contínuo** hidrodinâmico (`0,18 s`) na parede de onda curva estendendo o **sistema de combos encadeados + *cash-in*** (*cutback → aerial → tubo*, usando carve/pump como elos de continuidade e saída limpa para *cash-in*), swipe ↑ cutback/aerial (gravidade reduzida), swipe ↓ duck dive / tubo (risco crescente), tap cutback, hold = pump; obstáculos (pedras, boias, surfistas); Dutch angle `4–8°` + aproximação no tubo; transição **Skate → Surf** píer **"SPLASH!"** com **QTE cinético não-letal** (também em setpieces de onda); 12–16 chunks + 10k simulações.
  2. **`modes-snow` (`game/src/modes/snowboard/**`, `docs/01-gdd/modalities/snowboard.md`):** **Carving contínuo** edge carve (`0,16 s`), superfícies **powder** (freia + spray) vs **gelo** (acelera + escorrega), estendendo os **combos encadeados + *cash-in*** (*grab → backflip/360° → edge carve*, com *edge carve* / pouso limpo como elos e *cash-in* em boost/Flow), swipe ↑ salto alpino, flick/hold no ar *grab / backflip / 360°* (pouso torto quebra o combo não bancado), swipe ↓ tuck/stomp; transições **Surf → Snowboard** (**"FREEZE!"**) e **Snowboard → Parkour** (**"DROP!"**) com **QTEs cinéticos não-letais**; 12–16 chunks + 10k simulações (total CI: **40.000 combinações**).
  3. **`render-audio-m2` (`game/src/render/**`, `game/src/character/**`, `game/src/audio/**`):** Paletas Costa e Alpino, equipamento morfável, VFX pool (`"SPLASH!"`, `"FREEZE!"`, `"DROP!"`, spray cartoon, powder, cristalização) e stems sintetizados `surf` (surf-rock) + `snowboard` (electro-rock) em 126 BPM.
- **Onda M2.2 (2 workers `Helium High`):**
  1. **`asset-delivery` (`game/vite.config.ts`, `docs/DEPENDENCIES.md`):** Split modular mantendo pacote inicial **<140 MB** (meta ≤100 MB) + registro completo de licenças.
  2. **`clip-capture` (`game/scripts/record-clip-15s.mjs`, `game/src/core/replay-driver.ts`):** Replay determinístico por seed gravando **clip vertical 9:16 de 15 s** (cadeia de combos → QTE `"SPLASH!"` → tubo → QTE `"FREEZE!"` → logo) + cena-régua de estresse das 4 zonas.
- **Onda M2.3 (Revisão Independente `Neon High` sem `fork`):** Auditoria visual das 4 zonas + close-ups + 40.000 combinações + clip 15 s + checklist térmico 30 min; correção P0/P1 até ≥8,0/10.
- **Gate M2:** Corrida completa de 2–4 min sem tédio com gente de fora + clip 15 s entendido sem narração *(3 excelentes > 4 medíocres)*.

---

### Marco M3 — Meta-Game, Monetização Híbrida, Telemetria e Teste Fechado
**Branch/PR:** `feat/m3-meta-monetization-analytics`

- **Pré-gate:** Criar e aprovar `docs/03-architecture/adr/0002-m3-sdks-and-backend.md` travando fornecedores Capacitor (Firebase + GameAnalytics + AdMob/AppLovin MAX — apenas 1 mediação por binário — + RevenueCat/Capacitor IAP, com modo mock/local para dev e testes).
- **Onda M3.1 (3 workers `Helium High` em paralelo, pastas disjuntas):**
  1. **`meta-loop` (`game/src/meta/**`):** Save local offline-first encriptado + outbox delta sync; **3 missões simultâneas** cruzando modalidades → **multiplicador permanente 1× até 30×**; garagem (4 equipamentos + 4 power-ups utilitários leves sem P2W + 6–10 conjuntos cosméticos multi-esporte); **Daily Triathlon Run** (seed diária global + ligas assíncronas de 30 jogadores); streak, baús e **Temporadas de 28 dias** (2 temporadas pré-produzidas em JSON remoto).
  2. **`monetization` (`game/src/monetization/**`):** Wrappers `IAdsProvider` / `IIapProvider` (mocks + bridges Capacitor); `ad-policy.ts` hardcoded e testado: Rewarded opt-in pré-carregado (teto 2–3/sessão: revive escudo 3 s, 2× acima da média, test-drive épico, reroll, baú diário); **intersticial bloqueado em D0–D2** e **desativado permanentemente após qualquer compra IAP** (pós-D3: máx. 1 a cada 3 corridas, cooldown ≥180 s); `iap-catalog.ts` (`remove_ads`, passe 28 d US$ 4,99–6,99, cosméticos, Starter Pack só pós-D1 após 1ª meta).
  3. **`analytics-ab` (`game/src/analytics/**`, `game/src/core/run-digest.ts`):** `consent-manager.ts` (LGPD/GDPR + ATT iOS antes do tracking); eventos de [telemetry-plan.md](telemetry-plan.md) + telemetria de mortes pós-transição (alerta >15%); Remote Config versionada + A/B determinístico + `RunDigest` antifraude com sanity check físico.
- **Onda M3.2 (`ui-meta` — `Helium High`):** Telas HQ a **30 fps no menu/garagem**: Garagem, Loja, Missões (1×→30×), Passe 28 d, Daily Triathlon/Ligas, Pôster de Resultado + Review Prompt nativo **somente em vitória/recorde/missão**.
- **Onda M3.3 (Revisão Independente `Neon High` sem `fork`):** Auditoria zero P2W, bloqueio D0–D2/pós-IAP, ATT/privacidade, offline-first, `RunDigest` e regressão de performance; correção P0/P1 até ≥8,0/10.
- **Gate M3 (Teste fechado — centenas de usuários reais):** D1 ≥38%, sessões/dia ≥3, crash-free ≥99,5%, funil FTUE sem abandono massivo *(D1 <30% após iterações → pivotar/matar)*.

---

### Marco M4 — Soft Launch, ASO, CI/CD de Lojas e Auditoria Final (`Neon Extra / xhigh`)
**Branch/PR:** `feat/m4-soft-launch-release`

- **Onda M4.1 (2 workers `Helium High` em paralelo):**
  1. **`release-ops` (`game/src/i18n/**`, `.github/workflows/release.yml`, `game/fastlane/`):** Localização completa **PT-BR e EN**, pipelines Android AAB / iOS IPA, game loop Firebase Test Lab (30 min térmico contínuo), checklist anti-"site embrulhado" App Store/Play Store.
  2. **`aso-pack` (`docs/04-production/aso-package/**`, `game/src/ui/share-card.ts`):** Metadados ASO PT-BR/EN, roteiro de 3–4 variantes de ícone 48 px, sequência de screenshots (1ª tela = transição), criativos do clip 15 s, cartão compartilhável em 1 toque e guia Onda 1 (Brasil/Filipinas) → Onda 2 (Tier 1).
- **Onda Final — Auditoria Independente Ponta a Ponta (`Gemini Neon Extra / xhigh`, sem `fork`):**
  1. **Arquitetura & Hot Paths:** TS estrito, zero alocação por frame em `fixedUpdate`/`render`, isolamento engine-agnostic, zero vazamento de estado entre corridas.
  2. **Orçamento Mobile:** draw calls ≤150, tris ≤100k alvo térmico (≤600k teto), texturas ≤256 MB, RAM <600 MB, bundle inicial <140 MB (meta ≤100 MB), cold start ≤4–5 s, floating origin 1000 m, menu 30 fps.
  3. **Gameplay & Solvabilidade:** 40.000 combinações 100% vencíveis, janelas em `dt` (coyote 100 ms, buffer 160–180 ms, soft stumble, hit-stop 40–50 ms), transições não-letais + 1,2 s assistência + 5–8 s seguros.
  4. **Visual & Áudio Hi-Fi Rush:** prints das 4 zonas + close-ups + thumbnail 48 px + clip 15 s + WebAudio 126 BPM / ON BEAT +25%.
  5. **Economia, Monetização & Privacidade:** zero P2W, intersticial bloqueado D0–D2 e zerado pós-IAP, ATT/consentimento, `RunDigest`, 2 temporadas pré-produzidas.
  6. **Documentação & Licenças:** 100% dos docs atualizados, `docs/DEPENDENCIES.md` completo, **nota honesta (0–10)** e **lista explícita de defeitos residuais** (P0/P1/P2).
  - Qualquer item P0/P1 (ou nota < 8,0) aciona onda corretiva cirúrgica (`Helium High`, máx. 2 ciclos) e re-auditoria pelo `Neon Extra` até aprovação limpa.
- **Gate M4 (Soft Launch):** D1 ≥38%, D7 ≥12%, D30 ≥4%, CPI Android ≤US$ 0,50 (mercados-teste), LTV90/CPI ≥1,4× (≥1.000 installs/coorte).

---

## 5. Plano de Verificação

### Automatizada (CI + fim de cada onda)
```bash
npm --prefix game run typecheck
npm --prefix game run lint
npm --prefix game test -- --run --coverage
npm --prefix game run test:solvability
npm --prefix game run build
node game/scripts/verify-bundle-budget.mjs
node game/scripts/visual-qa.mjs
npm --prefix game run cap:sync:android
./game/android/gradlew -p game/android assembleDebug
```

### Manual (obrigatória nos Gates)
- **Web mobile HTTPS (GitHub Pages):** playtest no navegador do celular e das 5 pessoas no M0.
- **Aparelho real (Galaxy A54 / iPhone 12):** cold start (≤4–5 s), FPS p95 (≤16,7 ms; sustentado ≤11 ms), draw calls (≤150), teste térmico contínuo (15 min M0; 30 min M2/M4), ergonomia one-handed.
- **Playtests externos:** 5 pessoas sem tutorial no M0; percepção da transição no M1; corrida 2–4 min + clip 15 s sem narração no M2.
- **Aprovação visual pelo Matheus:** cenas-régua (prints antes/depois + close-ups + thumbnail 48 px) por zona.
- **Métricas reais:** teste fechado (M3) e Soft Launch Onda 1/2 (M4).

---

## 6. Riscos e Critérios de Replanejamento
- **WebView não fecha 60 fps/feel no Galaxy A54 no M0** após 2 iterações → disparar **critério de escape da [ADR 0001](../03-architecture/adr/0001-engine-selection.md)** (migrar para Unity 6 LTS antes do M1).
- **Inverted hull estoura 150 draw calls** → reduzir via LOD/instancing/batching ou registrar ADR de alternativa por medição real.
- **Pressão na VM (load > 4 ou RAM > 12 GB)** → reduzir paralelismo do swarm para 1–2 workers `Helium High` por onda.
- **Revisão reprova 2 ciclos seguidos na mesma frente** → encerrar tuning paramétrico e redesenhar estruturalmente com o Matheus.
