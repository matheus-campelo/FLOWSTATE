# Arquitetura de Sistemas — FLOWSTATE

> **Base unificada M0 + M1 + M2 (31/12/2026)** · O fork legado 3-faixas (`?classic=1` / `WorldRenderer` / `GameApp` / `RunnerAvatar`) foi aposentado. O runtime executa o ciclo completo das 4 zonas (`ZoneDirector`: `Parkour → Skate → Surf → Snowboard → Parkour`) integrando `AraraRace` + `SkateRace` + `SurfRace` + `SnowboardRace` + `AraraScene` (`SkateScenery`, `SurfScenery` e `SnowboardScenery` pré-aquecidas e com culling por zona) + `AraraAthlete` (`SkateRig` + `SurfSnowRig`) + `AdaptiveMusicMixer` (4 stems a 126 BPM) sobre o núcleo zero-GC agnóstico de engine (`ComboChain`, `KineticQte`, `FloatingOrigin`, `EventBus`, `DifficultyCurve`, `DeathCause`, bitsets `Uint32Array(4)`).

Versão 0.5 — 31/12/2026. Decisões são hipóteses com critério de revisão; spike com evidência derruba qualquer uma. Engine: Three.js + Capacitor ([ADR 0001](adr/0001-engine-selection.md) aceita); `src/core/`, `src/track/`, `src/modes/`, `src/meta/`, `src/monetization/` e `src/analytics/` são estritamente agnósticos de engine (proibidos de importar `three` ou `@capacitor/*` via ESLint).

## 1. Modality State Machine (FSM)
Física/comportamento por esporte sem acoplar um ao outro: estados `ParkourState`, `SkateState`, `SurfState`, `SnowboardState`, `TransitionState` sobre o mesmo corpo. Cada estado consome um `InputBuffer` único e aplica seu `MovementProfile` (aceleração, gravidade, curva de pulo, resposta lateral, multiplicador de FOV).
- Controller **cinemático custom** por zona; colisão simples e previsível (AABB/cápsula) — runner pede justiça e determinismo, não simulação física pesada.
- **Passo fixo** de simulação desacoplado do render; input com buffer/coyote declarados ([01-core-loop-and-controls.md](../01-gdd/01-core-loop-and-controls.md)).

## 2. World & Chunk Streamer
- Chunks curados por zona com slots de entrada/saída garantidos (≥1 trilha válida, validado por teste).
- **Object pooling total:** zero alocação por frame nos caminhos quentes; nada de criar/destruir durante a corrida.
- **Biome Transition Controller (`ZoneDirector`):** pré-aquece a próxima zona `~15 s` antes do portal (`shouldPrewarmNextZone` -> `transition:prepare` -> `AraraScene.prewarmZone(modality, seed)`), dispara o QTE cinético não-letal (`"CRASH!"`, `"SPLASH!"`, `"FREEZE!"`, `"DROP!"`) na fronteira e transfere velocidade (`carriedSpeedMps`) + `ComboChain` aberta (`chainCount`, `multiplier`, `pendingFlow`, `flowScore`) com `1,2 s` de invulnerabilidade pós-transição e sem realocar memória (`renderer.info.memory` invariante no retry das 4 zonas).
- **Culling por zona:** apenas a zona ativa é exibida (`setParkourVisible(false)` e ocultação das demais `*Scenery`), enquanto `SkateScenery` / `SurfScenery` / `SnowboardScenery` (`<= 42 DC`) e o rig ativo (`SkateRig` / `SurfSnowRig`, `<= 2 DC`) assumem o render, mantendo toda zona estritamente `<= 150 DC` (`57–92 DC` medidos) e `<= 100k` triângulos.

## 3. Pipeline visual cartoon (Hi-Fi Rush) em mobile
- **Iluminação compartilhada.** O [ADR 0003](adr/0003-iluminacao-pbr.md) registra o caminho do M0 com `RacePipeline`: única sonda RGBE local em PMREM (`env_rio.hdr`), sol direcional estabilizado com `PCFShadowMap`, luz hemisférica preenchendo sombras e `ACESFilmicToneMapping` + `BloomOutput` em 1/4 de resolução no preset `high`/`ultra` (`MSAA 2x`/`4x`, fallback `SMAA`).
- **Materiais & Instancing zero-GC.** `SurfaceMaps` compartilha micro-relevo e tabela ORM por UV1; cidade, abismo, estênceis e props usam `Batch` / `SceneryMesh` por LOD de distância; coletáveis (`<= 2 DC`), toldos elásticos (`1 DC`), revoada de araras (`1 DC`), varais (`1 DC`), speed-lines (`1 DC`), rastro de tinta (`1 DC`) e obstáculos procedurais (`lap >= 1`) usam `InstancedMesh` pré-alocados com zero realocação no retry (`renderer.info.memory` invariante).
- **Contorno inverted hull & Stepped 15 fps.** `AraraAthlete` consolida o contorno em uma única `SkinnedMesh` (`1 DC`, desativado quando rival `> 18 m` ou em `low`/`minimal`) com toggle `steppedAnimation15Fps` quantizando pose em `15 Hz` sobre raiz/câmera suaves a `60 Hz`.

## 4. Meta-game, live ops e A/B
Estado local primeiro (offline funciona, live ops degrada com graça); **config remota** para tuning de negócio; eventos de analytics com nome/propriedades/pergunta registrados; A/B com atribuição por instalação, amostra mínima e métrica primária declaradas antes.

## 5. Estrutura de código (`game/src/`)
```
game/                # projeto da engine (ADR 0001)
src/
├── core/            # contracts, fixed-loop, arara-input, floating-origin, event-bus,
│                    # combo-chain, kinetic-qte, difficulty-curve, hfsm, input-buffer
├── track/           # solvability, solvability-simulator, zone-director, chunk-streamer, object-pool
├── modes/           # parkour/ (arara-course, arara-race, parkour-profile, chunks),
│                    # skate/ (skate-profile, skate-tricks, skate-course, skate-race),
│                    # surf/ (surf-profile, surf-course, surf-race),
│                    # snowboard/ (snowboard-profile, snowboard-course, snowboard-race)
├── character/       # arara-athlete (11 poses + poseSkate/poseSurf/poseSnowboard, stepped 15fps, SkinnedMesh outline), skate-rig, surf-snow-rig
├── meta/            # missões, moedas, passe, ranking, eventos (M3)
├── monetization/    # ads, IAP, remove-ads (M3)
├── analytics/       # eventos, funil, A/B (M3)
├── render/          # race-pipeline, surface-maps, arara-scene, skate-scenery, surf-scenery, snowboard-scenery, arara-city, arara-roofs, arara-mesh, perf-monitor, quality-presets
├── audio/           # sfx-synth (24 vozes) + adaptive-music (126 BPM vertical stems + ON BEAT)
├── platform/        # mobile-platform (Capacitor)
└── ui/              # arara-game, arara-view, arara.css, hud-state
```
Um dono por sistema; comunicação por eventos/contratos tipados. Se o critério de escape da ADR 0001 disparar (migração para Unity), a estrutura equivalente vive em `game/` e este doc é atualizado no mesmo PR.

## Sistemas — relatório Gemini 29/12/2026 (independente de engine)

- **HFSM em 2 camadas:** máquina superior de modalidade (parkour/skate/surf/snowboard/transição) injeta perfil físico; sub-máquina locomotora (grounded/airborne/slide/grind-wallrun/stumble/dead). Blackboard desacoplado + event bus: estados leem sensores e comandam movimento/animação; testável sem cena.
- **Gerador determinístico com validação de solvabilidade** (máscaras de faixa + fórmulas físicas + simulador CI de 10k chunks/esporte) — detalhe em [02-modalities-spec.md](../01-gdd/02-modalities-spec.md).
- **Offline-first com outbox:** núcleo 100% offline; ganhos/missões em fila local encriptada, sync por delta com validação no servidor ao reconectar; IAP e ligas exigem conexão. Economia orientada a dados (catálogos remotos com cache versionado), transações idempotentes com validação de recibo server-side.
- **Integridade de placar sem servidor em tempo real:** digest da corrida (semente, duração, distância, transições, combo máx., picos de velocidade) + sanity check físico no servidor antes de gravar.
- **Wrappers por interface** para ads/IAP/backend/analytics/leaderboard — troca de provedor sem tocar gameplay. Um único SDK de mediação por binário.
