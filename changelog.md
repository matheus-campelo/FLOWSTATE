# Changelog — FLOWSTATE

## M0 · toque da claraboia e publicação jogável — 2027-01-01

- Ajustado o aviso de ação ao alcance real do apoio com o buffer existente. Foram aceitos todos os 53 toques testados nos passos indicados, em quatro velocidades. Abertura, controles e M0b em aparelho continuam pendentes de validação.
- Matheus pediu a integração na main e o link jogável pelo GitHub. O README e o handoff agora apontam para a [partida principal](https://matheus-campelo.github.io/FLOWSTATE/) e o [M0b isolado](https://matheus-campelo.github.io/FLOWSTATE/?m0b=1). Sem mudança de gate.
- Validação local em Windows, Node 22.23.5. Typecheck, lint, 236 testes em 33 arquivos, 31 da seleção de solvabilidade, build e orçamento de 2.212.928 B passaram. O aviso do Vite para Three.js continua.

## M0 · abertura, primeira largada e retorno — 2026-12-31

- A capa prepara a cena inicial, o placar inerte e a saída gráfica usada na troca automática de qualidade. O modo mudo mantém a batida lógica sem abrir o contexto de áudio. Menus estáticos param de pedir quadros após a preparação. Ajuste de tolerância numérica no limite de 16,7 ms.
- [Três aberturas do Chromium por versão](docs/03-architecture/mobile-performance.md#primeira-largada-e-repetição--31122026), 390 × 844. Em 270 intervalos iniciais, 9 acima de 50 ms na referência e nenhum após preparar a cena. O maior ainda foi de 34,8 ms. Abertura com preparação 2,50–2,60 s. O toque até o primeiro movimento da repetição levou 39,6–39,9 ms em JS. Sem extrapolar para celular.
- Windows. Typecheck, lint, 232 testes em 33 arquivos, 31 de solvabilidade, build e orçamento de 2.212.756 B passaram. QA visual, apoios, M0b, oito telas e os dois replays de relatório passaram. Aviso de tamanho do Three.js mantido.

## M0 · relatório local e replay dos gestos — 2026-12-31

- [Sessão em aparelho e fichas dos dois grupos](docs/04-production/testes-em-aparelho.md). `?medir=1` registra o intervalo entre quadros, picos de desenho, preset, tentativas, manobras e causa. `?medir=gestos` acrescenta até 1.024 amostras de toque. Dados voláteis, gravação desligada por padrão, exportação manual na pausa ou no resultado.
- Windows. Typecheck, lint, 230 testes em 33 arquivos, seleção de 31, build, orçamento (2.212.029 B). As 24 capturas gerais, quatro pares de apoios, layouts e M0b passaram. O replay com os JSONs dos dois modos e o caminho sem área de transferência passaram depois de incluir também a métrica de CPU até o primeiro movimento. Vite ainda sinaliza o chunk Three.js.
- O relatório curto da primeira largada apontou um engasgo ≥100 ms no Chromium. Investigar separadamente. Toque original da issue #4, latência física, térmica, GPU e os dois grupos continuam N/D.

## M0 · pôster único no HTML offline — 2026-12-31

- Capa e resultados passam a compartilhar a imagem pelo CSS. No build standalone da corrida padrão, o arquivo caiu de 3.148.088 para 2.595.161 bytes sem recompressão da arte. Medição local sobre `891dcff`, antes de incluir a instrumentação opcional.
- Oito tamanhos de tela com `FLOWSTATE_QA_HTML` e `--native-gl --layouts` passaram no Chromium do Windows. Conferidos a capa e os dois enquadramentos de resultado.

## M0 · contato das manobras e escolha na saída do trilho — 2026-12-31

- Corrimão e cabo passam a soltar o atleta no metro físico da ponta. Aceleração ou entrada tardia estendiam o apoio no ar. Um gesto para baixo durante o apoio agora emenda a descida ao rolamento perto do chão. No M0b, o skate usa o mesmo fim físico sem o rolamento.
- Mão no vidro, solas alinhadas no corrimão, braços no cabo, rasteira e rolamento acima do piso. A câmera desvia do poste e passa por baixo do toldo. [Reprodução em quatro pares de vistas](docs/04-production/m0-voo-da-arara.md#apoios-e-saídas--31122026).
- Windows local. Typecheck, lint, 225 testes em 31 arquivos, seleção de 31 de solvabilidade, build e orçamento de 2.203.669 B passaram. Vite avisa sobre o tamanho de Three.js. Chromium com GL nativo passou em 24 capturas, 8 vistas de apoio, 3 linhas M0b e 8 tamanhos de tela. Celulares e validação humana pendentes.

## M0 · placar e leitura do percurso — 2026-12-31

- O placar quebrava de linha no meio do combo e o aviso do mural ocupava quatro linhas. Separei Flow confirmado, fichas e sequência aberta. O arco fica abaixo dos pés e continua aceitando arraste. Reduzi mensagens duplicadas e substituí formatação contínua de pulso e temporizador por tabelas discretas.
- A largada agora oferece o toque na claraboia. As dicas de ponte, barreira e tanque consultam a pista da volta. Conferi os 65 percursos distintos no [teste das indicações](game/src/ui/parkour-cues.test.ts). A separação entre modalidade e velocidade foi ajustada após inspeção do teste responsivo.
- Windows, Node 22.23.5. Typecheck, lint, 206 testes em 31 arquivos, seleção de 31, build e orçamento de 2.200.586 B passaram. Aviso de tamanho do vendor-three. QA Chromium padrão, oito tamanhos e as três rotas do M0b passaram. Leitura humana em cinco segundos continua N/D.

## M0 · gestos iniciados no aviso de manobra — 2026-12-31

- O aviso interrompia o controle da pista. Unifiquei a captura e preservei o atalho de toque curto enquanto o aviso está ativo. Um movimento lateral pode preceder o salto sem encerrar a oportunidade e sem converter direção em ação vertical.
- [Reprodução e evidência](docs/04-production/m0-intencao.md). No Chromium do Windows, os 24 casos de salto, direção e toque sobre o aviso falharam antes e passaram depois. Typecheck, lint, 36 testes dirigidos e build passaram. QA padrão passou com a saída do mural por toque real do navegador na captura 16. A issue #4 ainda requer toque no aparelho.

## M0 · resultado, revanche e preferências — 2026-12-31

- A pausa gravava recordes e o empate dizia que faltava 1 m. [Resultado e repetição](docs/04-production/m0-voo-da-arara.md) agora comparam a tentativa completa e o recorde anterior. O melhor combo só conta elos confirmados. A queda orienta pelo obstáculo da pista contínua, o duelo informa a diferença e a chegada do M0b mostra tempo e extensão do grind quando houver.
- O novo painel usa a ilustração da capa, tem versão horizontal, retoma o som do corrimão depois da pausa e conserva ajustes com fallback em memória. O teste de toques e recarga encontrou proximidade nos controles de modo e no botão de fechar. Aumentei o espaço e conferi as capturas de 320 × 568, 390 × 844, 568 × 320 e 844 × 390.
- Windows, Node 22.23.5. Typecheck, lint, 202 testes em 30 arquivos, seleção de 31, build e orçamento de 2.198.151 B passaram. Aviso de tamanho em vendor-three. Chromium com `--native-gl --layouts` passou em oito tamanhos, com movimento no primeiro passo após a revanche. O M0b passou nas três linhas. Latência física segue N/D.

## M0b · passagem jogável em trecho isolado — 2026-12-31

- Matheus autorizou experimentar a ligação entre parkour e skate após estabilizar os controles. A [pista de 278 m](docs/04-production/m0b.md) preserva corpo, combo e impulso. A marca do pouso e o brilho do único trilho indicam a próxima oportunidade. Há saída manual, passagem baixa, recuperação e repetição sem gravar recordes. M1 e M2 seguem congelados.
- Uma busca com 1.024 trajetórias geradas encontrou 197 quedas em emendas. O limite lateral usava a distância anterior à integração. Corrigida a consulta para o mesmo ponto do piso, 1.024 chegaram ao fim. O teste de toque começa as três rotas com um vault deliberado para separar o efeito do pouso de um tropeço inicial.
- Windows, Node 22.23.5. Typecheck, lint, 195 testes em 29 arquivos, seleção de 31 testes, build e orçamento de 2.190.427 B passaram. Vite avisa sobre o tamanho de vendor-three. QA Chromium 390 × 844 padrão passou e o HTML isolado completou as rotas em 17,97 / 19,85 / 19,80 s de simulação. Aparelho, entrevista, nota e aprovação pendentes.

## M0 · leitura da pista, pouso visível e corrida sobre a cidade — 2026-12-31

- A câmera cortava a rival e os pés na descida. Enquadramento limitado pela projeção, rastro duplo só em ação, ilha de casas, trem, torres, vegetação e pinceladas na pista. Corrigidos a fase da passada, a direção do giro e o instante do rolamento. Equipamento e fichas redesenhados.
- A ponte de 131 m aparecia dos dois lados. O teste antigo reproduzia a condição incorreta. A regressão compara o piso físico e a marcação nas 65 pistas, incluindo encaixe das peças na curva.
- Capturas por passos fixos e benchmark separado. O lint agora ignora as cópias de distribuição produzidas em qa-artifacts. Typecheck, lint, 187 testes, 31 de solvabilidade, build de 2.177.372 B, orçamento e 24 capturas passaram localmente. Picos medidos e ressalvas na [ficha do M0](docs/04-production/m0-voo-da-arara.md).

## M0 · pousos, mural e mercado com resposta coerente — 2026-12-31

- Toque e salto confirmam a claraboia na mesma janela. O salto antecipado do mural respeita o comando lateral e deixa a parede sem reencaixe. O mercado pede o gesto da linha baixa quando o jogador está sob o toldo.
- Corrimão, lona e rolamento continuam o combo. Cada salto permite um giro. O tanque usa a folga mínima para evitar raspão falso antes do choque frontal. O toldo animado corresponde ao contato nas voltas seguintes.
- Verificação local em 31/12, Windows e Chromium com GPU de desktop. Typecheck, lint, 184 testes, 31 verificações de solvabilidade, build, orçamento de 2.168.084 B e 24 capturas passaram. A medição em aparelho continua pendente.

## M0 · Direção e ações verticais da issue #4 — 2026-12-31

O objetivo era dirigir com um polegar sem perder puxadas deliberadas. Na base `96c17e6`, o flick mudava a âncora usada pelo filtro de Y. A [bateria de replays](docs/04-production/m0-intencao.md) reproduziu ações verticais em 152/200 trajetos laterais e 40/200 divergências nos gestos deliberados. A separação das direções, o ganho progressivo de X, o rearmamento e a correção de cancelamento reduziram os dois contadores a zero nos mesmos casos. O teste físico continua pendente. Matheus autorizou o M0b isolado após estabilizar os controles, mantendo os marcos seguintes congelados.

Verificação local em 31/12/2026, Windows, Node 22.23.5, npm 11.6.4. Antes, 149 testes e 31 na seleção de solvabilidade, 2.167.295 bytes e 24 capturas SwiftShader sem erros. Depois, typecheck, lint, 170 testes em 26 arquivos, 31 na seleção, build e orçamento passaram, com 2.167.512 bytes e o aviso do Vite sobre Three.js. O QA do Chromium com `--native-gl` em 390 × 844 passou nas 24 capturas, sem erros de execução. Os dois backends são diagnósticos de PC. Nenhuma medição física ou nota.

## Integração do roteiro v0.5 e continuidade no Codex — 2026-12-31

O PR #5 definiu a prioridade dos controles e o experimento M0b. A integração concilia esses critérios com o código e as evidências já existentes de M1 e M2. README, ROADMAP e GDD distinguem implementação experimental de aprovação de marco. O HANDOFF e o prompt de continuidade orientam a próxima sessão a partir da `main`, com a issue #4 como primeira tarefa.

## [Organização local e conferência do GitHub] — 2026-12-31

### Objetivo
Manter uma única raiz de trabalho e preservar a integração M0–M2, os commits anteriores e as evidências locais de QA.

### Problemas e correções
1. A raiz continha 218 arquivos idênticos aos de `9ed9c64`. O clone em `FLOWSTATE/` passou para a raiz com seu histórico, Git LFS, dependências em `game/` e capturas. A estrutura inicial foi arquivada fora do projeto com verificação SHA-256 e um bundle Git separado.
2. O worktree `M0/` estava limpo e a branch acompanhava `origin/main`. Conferidas as seis árvores equivalentes, o histórico local ficou na tag `archive/m0-local-2026-12-31`. O worktree foi encerrado e a branch passou a acompanhar `origin/feat/m0-voo-da-arara-manobras` em `c4cfa9c`.
3. O [guia de continuidade](HANDOFF.md) registra a branch ativa, a base publicada e o PR #5 pendente. O clone usa `pull.ff=only` localmente. O Node 22 portátil de `M0-tools` ficou fora do repositório. Nenhum push, merge ou novo marco.

### Verificação local
Em 31/12/2026, na raiz consolidada, Windows, Node 22.23.5 e npm 11.6.4, com as dependências existentes de `game/` em `b9ffe60`.

- `git fsck`, `git lfs fsck`, `npm ls --depth=0`, typecheck e lint passaram.
- Vitest passou em 25 arquivos, 149 testes. A seleção `test:solvability` passou nos 31 testes da própria suíte.
- Build Vite e `budget` passaram com 2.167.295 bytes (2,067 MiB) no bundle web. Aviso do Vite para `vendor-three` com 629.891 bytes minificados.
- O Vite respondeu HTTP 200 em localhost para a página, a entrada do jogo, a interface, o módulo de renderização e o ícone. Sem nova avaliação visual, medição em celular ou aprovação de gate.

## [Handoff — preparação para troca de agente] — 2026-12-31

### Goal
Deixar o repositório pronto para outro agente continuar sem perda de contexto após o run Teamwork parar por cota (429).

### Problems Faced & Fixes
1. **Contexto do time só em pasta scratch (volátil)** — copiado para `docs/04-production/handoff/` (SPEC, revisão, baseline, gate M0, peers, relatórios).
2. **Trabalho M0–M2 não commitado** — salvo em branch local `feat/m0-m2-integrated-wip` (sem push/merge).
3. **Node ausente do PATH** — testes não puderam ser re-rodados nesta sessão; registrado em `HANDOFF.md` como primeira ação.
4. **Agente seguinte sem contexto de chat** — criado `docs/04-production/handoff/PROMPT-AGENTE.md` (prompt autocontido para ChatGPT/Codex ou outro agente: leitura obrigatória, estado, regras, ordem de trabalho e rotina de atualização do handoff).

Ver `HANDOFF.md`.

## [M2 Wave 2 — Full 4-Zone Scene/Rig/UI/Audio Integration, Visual QA & M2 Docs] — 2026-12-31

### Goal
Complete Milestone M2 by integrating `SurfRace` and `SnowboardRace` with `ZoneDirector` (`parkour -> skate -> surf -> snowboard -> parkour`), embedding `SurfSnowRig` inside `AraraAthlete`, mounting and pre-warming `SurfScenery` & `SnowboardScenery` in `AraraScene`, wiring all 4 modalities in `AdaptiveMusicMixer`, HUD/QTE/Overdrive UI (`arara-game.ts`, `arara-view.ts`, `arara.css`), extending `visual-qa.mjs` to all 4 zones (`21..24`), and syncing M2 documentation.

### Problems Faced & Fixes
1. **Cross-zone ink ribbon streak on zone transition (`24-snowboard-alpine.png`)**:
   - *Cause*: `AraraScene.updateRibbonAndSpeedLines()` checked `(lap > 0 && s < this.ribbonLastS)` to clear the trail ring buffer, which did not fire when switching zones at `lap === 0` (`s` resetting from `135 m` in Surf back to `0 m` in Snowboard), leaving an old world-Z vertex stretching across the sky.
   - *Fix*: Tracked `activeRenderModality` in `AraraScene.render()` and cleared `ribbonCount = 0`, `ribbonLastS = -999`, `ribbonMesh.visible = false`, and `prevTime = -1` whenever the active modality changes.
2. **Chopped floating lip blocks in Surf tube & portrait `.hud-combo` clipping (`22-surf-wave-tube.png`, `24-snowboard-alpine.png`)**:
   - *Cause*: Splitting each `wave_tube` into 6 spaced `3.5 m` segments with `stepS * 0.62` created disconnected foam lip blocks, and `SNOWBOARD` + `7267 FLOW 16 ★` squeezed `.combo-pill` at `390 px` width, clipping `+196`.
   - *Fix*: Rendered each `wave_tube` hazard as a single continuous curved wave barrel (`slot.length = Math.max(6, h.depth)`), and added `flex-wrap: wrap` + compact mobile spacing on `.hud-combo`, `.rank-badge`, `.combo-pill`, and `.score-pill` in `arara.css`.
3. **Visual QA Surf steering & `locomotion` field mismatch (`visual-qa.mjs`)**:
   - *Cause*: `SPLASH!` hit launches at `x = 2.6`, which ran into `rock` (`s = 106, [1.2, 4.2]`) without steering left first, and `window.__FLOWSTATE_DEBUG__.getSnapshot()` reports raw `ap.motion` (`'tube'`) rather than `RunnerSnapshot.locomotion` (`'special'`).
   - *Fix*: Steered left (`swipe_left`) past `s = 114` before carving right (`swipe_right`) into `wave_tube` (`s = 130`), and accepted `'tube' | 'special'` in `22-surf-wave-tube.png`.

### Verified Metrics & Checks
- `tsc --noEmit`: 0 errors | `eslint .`: 0 errors | `vitest run`: 25 files / 149 tests passed | `test:solvability`: 2 files / 31 tests passed (`10,000` combinations × 4 sports).
- `vite build` & `budget`: `2.067 MB` (11 files, within `100 MB` target).
- `visual-qa.mjs` (SwiftShader, `390×844`): 24 screenshots PASS, `0` console/runtime errors, `57–92 DC` (`<= 150`), `15,416–56,592 tris` (`<= 100,000` across Skate/Surf/Snowboard, `<= 600,000` cap), 4-zone retry (`Snowboard -> Parkour`) memory invariant (`164` geometries, `23` textures).
- `visual-qa.mjs --timing --native-gl`: `high` `101.56 fps` / `15.5 ms` p95 (`94 DC`, `56,886` tris), `medium` `96.31 fps` / `16.2 ms` p95 (`92 DC`), `low` `101.21 fps` / `16.6 ms` p95 (`85 DC`), `minimal` `129.31 fps` / `8.3 ms` p95 (`55 DC`).

## [M1 Wave 2 — Multi-Zone Skate Integration, Audio, Visual QA & Docs] — 2026-12-31

### Goal
Unify the multi-zone continuous runner loop (`Parkour ↔ Skate`) across `AraraGame`, `ZoneDirector`, `SkateRace`, `AraraAthlete` (`SkateRig`), `AraraScene` (`SkateScenery` + `SKATE_PALETTE`), `AdaptiveMusicMixer` (`126 BPM`), HUD/controls, `visual-qa.mjs` Skate checkpoints, and M1 documentation (`docs/01-gdd/modalities/skate.md`, `02-modalities-spec.md`, `system-architecture.md`, `scope-matrix.md`, `ROADMAP.md`, `changelog.md`).

### Problems Faced & Fixes
1. **Parkour vs Skate QTE ownership conflict on `ZoneDirector` (`"CRASH!"`)**:
   - *Cause*: `AraraRace`'s `Athlete.step()` and `Athlete.steer()` update and resolve `race.player.qte` directly; sharing that same `KineticQte` reference with `ZoneDirector` would double-tick `timeRemainingSec` and consume the transition gesture before `ZoneDirector.submitQteGesture` could finalize the zone switch.
   - *Fix*: Kept `ZoneDirector` on its own `KineticQte` instance while sharing `eventBus`, routed discrete gestures and `#qte-prompt` clicks during `zoneDirector.phase === 'transition_qte'` to `zoneDirector.submitQteGesture(...)` before stepping the active race, and updated HUD/camera/debug snapshot to inspect `zoneDirector.qte` whenever a transition QTE is active.
2. **Entry deck & `"CRASH!"` billboard coordinate & visibility sync (`19-skate-boardwalk.png`)**:
   - *Cause*: Parkour uses `center(s)` sinusoidal road offsets and `SLOPE = 0.08`, whereas `SkateCourse`/`SkateScenery` use straight `X` coordinates (`road = 0`) and `SKATE_SLOPE = 0.04` with the `"CRASH!"` billboard anchored at `s = 18` (`-18` Z) and entry rail at `s = 4..26, x = 2.7`. Additionally, setting `scene.background = skateScenery.skyTexture` (`DataTexture` with `flipY = false`) rendered an inverted crimson top band behind `skyBackdrop`.
   - *Fix*: Added `AraraAthlete.poseSkate(...)` + `AraraScene.frameCameraSkate(...)` aligned to `SKATE_SLOPE = 0.04`, synced `SkateCourse` into pre-allocated `SkateSegmentData` pools (`syncSkateCourse` only on `(seed, lap, coins)` changes, zero per-frame allocations), culled all Parkour meshes when Skate is active (`59 DC`, `17,630–17,664 tris`), triggered `skateScenery.triggerCrashBillboard()` upon entering Skate, and set `scene.background = new THREE.Color(SKATE_PALETTE.skyZenith)` so `SkateScenery`'s banded sunset backdrop reads cleanly.
3. **`bounce_awning` squash event missing & portrait HUD `.score-pill` line wrap**:
   - *Cause*: `arara-race.ts` did not emit `player:vault` with `obstacleKind: 'bounce_awning'` on elastic canopy bounce (`bounceTimers` never fired), and adding the `SKATE` zone pill in `.hud-combo` caused `.score-pill` (`30 FLOW 4 ★`) to wrap onto two lines at `390 px` width.
   - *Fix*: Emitted `this.evVault` (`obstacleKind: 'bounce_awning'`) in `game/src/modes/parkour/arara-race.ts`, added `white-space: nowrap; flex-shrink: 0;` to `.score-pill`/`.rank-badge`/`.zone-pill` and `min-width: 0` to `.combo-pill` in `arara.css`.
4. **Type-narrowing & `prefer-const` checks in `arara-game.ts` / `arara-athlete.ts`**:
   - *Fix*: Handled `qtePrompt.onclick` per active modality (`race.player.submitQteGesture` vs `skateRace.player.qte.submitGesture`) and declared `race`, `skateRace`, `zoneDirector`, `music`, and `legRz` as `const`.

## [M0 Gate Review Repair & Doc Sync] — 2026-12-31

### Goal
Land remaining P2 scene/QA fixes in `arara-scene.ts`, `arara-game.ts`, and `visual-qa.mjs`, and synchronize M0 documentation (`m0-voo-da-arara.md`, `parkour.md`, `system-architecture.md`, `ROADMAP.md`) with the unified engine and `PENDING PHYSICAL DEVICE` gate status.

### Problems Faced & Fixes
1. **Per-frame closure allocation in `AraraScene.render()` [P2.2]**:
   - *Cause*: `activeCourse.roofs.find((r) => r.from === 131)` allocated a closure per frame for split-bridge sector visibility.
   - *Fix*: Replaced `.find(...)` with `activeCourse.isBridgeLeft` from `arara-course.ts` (`d3f172b1`), achieving zero per-frame allocations.
2. **`bounceTimers` index shift on scrolling `bounce_awning` canopies [P2.3]**:
   - *Cause*: `bounceTimers` was indexed by compressed visible-instance index `bounceIdx`, causing an active squash timer to transfer to the next awning when an earlier awning scrolled out of view.
   - *Fix*: Keyed `bounceTimers` and `bounceKeys` as a fixed slot table indexed by quantized world `s` (`Math.round(worldS)`), and propagated `reduced` (`prefers-reduced-motion`) to `race.player.reducedMotion`.
3. **Synthetic `16-combo-qte.png` at `4.67 m` with `0 FLOW` [P2.1]**:
   - *Cause*: `16-combo-qte.png` previously triggered `d.triggerQte('mural_exit')` synthetically at `4.67 m` instead of proving an organic mid-run combo chain + contextual QTE.
   - *Fix*: Updated `visual-qa.mjs` to execute a real mid-run sequence (Speed Vault at `21 m` -> Bounce Awning at `38 m` -> mid-air `Giro 360° Dir` -> Wall-Run onto mural `s = 58..76`) triggering the contextual `mural_exit` QTE naturally with `flowScore > 0`, `comboMultiplier >= 2`, and `pendingFlow > 0`, then resolving via `swipe_up`.
4. **Stale M0 documentation (`?classic=1`, 3-lane references, old 29/12 metrics) [P1.3]**:
   - *Fix*: Updated `docs/04-production/m0-voo-da-arara.md`, `docs/01-gdd/modalities/parkour.md`, `docs/03-architecture/system-architecture.md`, and `ROADMAP.md` to reflect the retired legacy fork, unified engine architecture, latest verified proxy metrics, and explicit `PENDING PHYSICAL DEVICE` hardware/human gate status.

## [M0 Wave 2] — 2026-12-31

### Goal
Complete Milestone M0 integration across scene/roofs (`arara-roofs.ts`, `arara-scene.ts`), reactive camera & zero-GC VFX, open-chain combo & diegetic QTE HUD (`arara-game.ts`, `arara-view.ts`, `arara.css`, `hud-state.ts`, `main.ts`), `window.__FLOWSTATE_DEBUG__` parity, clean retirement of the legacy 3-lane greybox files with `ui.test.ts` migration, and full `visual-qa.mjs` + `--timing --native-gl` verification.

### Problems Faced & Fixes
1. **CSS specificity overriding `.qte-prompt` button background**:
   - *Cause*: `.arara button { background: none; border: 0; }` (`0,2,0`) overrode `.qte-prompt` (`0,1,0`), stripping the pill background and border and overlapping `#hint` in portrait (`390×844`).
   - *Fix*: Increased selector specificity to `.arara .qte-prompt`, adjusted portrait bottom positioning (`12%`), and suppressed the generic `#hint` banner while `qte.active` is `true` in `arara-game.ts`.
2. **High-tier `--native-gl` p95 spike (`34.9 ms` on 144 Hz vsync) from distant street shadow casters**:
   - *Cause*: `street` scenery sectors had `castShadow = z < 38` on `high` tier alongside `far = 112 m`, pushing occasional shadow+bloom frames across the vsync boundary (`68.63 fps`, `p95 34.9 ms`).
   - *Fix*: Scoped `street` sector `castShadow` to `ultra` tier (`z < 28 && quality.tier === 'ultra'`) and calibrated `high` `far` culling to `90 m` (`112 m` on `ultra`, `74 m` on `low`/`minimal`), bringing `high` tier on `--native-gl` to `108.07 fps`, **`14.0 ms` p95** (`<= 16.7 ms` budget), `94 DC`, `56,886` tris.
3. **`visual-qa.mjs` touch choreography & `stepUntil` SwiftShader budget after manual ramp agency**:
   - *Cause*: Wave 1A removed auto-jump on ramps (`178.7 m`, `280.8 m`) and added new hazards (`hurdle 246`, `vault 115`, `bounce_awning 67`). Old blind tick counts missed manual jumps/dodges, and tight `step(4)` loops caused excessive SwiftShader renders (`CDP timeout` on `Input.dispatchTouchEvent`).
   - *Fix*: Replaced blind tick waits with adaptive `stepUntil` chunking (`40`/`16`/`4`), updated touch paths to perform manual ramp jumps and market awning slides, added `16-combo-qte.png` and `17-abyss-wallrun.png` checkpoints, and added `renderer.info.memory.{geometries,textures}` invariance checks across retry (`110` geometries, `17` textures invariant).
4. **Legacy 3-lane greybox retirement & `ui.test.ts` migration**:
   - *Fix*: Removed `?classic=1` fork in `game/src/main.ts`, removed legacy exports from `render/index.ts`, `character/index.ts`, `ui/index.ts`, migrated `game/src/ui/hud-state.ts` (`Bitset128` `Uint32Array(4)`, `formatQuaseRecordMessage`, `formatQteGesturePrompt`) and `game/src/ui/ui.test.ts` onto unified `AraraRace` + `ComboChain` + `KineticQte` + `DeathCause`, and deleted the 9 superseded legacy files after verifying zero remaining imports.

## [M0 Wave 1B] — 2026-12-31

### Goal
Close athlete visual close-up defects, add `steppedAnimation15Fps` and stylized parkour/trick poses, consolidate athlete draw calls (`<= 18 DC`, `<= 8,000 tris`), optimize `RacePipeline` `high`-tier frame time from `27.8 ms` to `<= 16.7 ms` p95 on host GPU (`--native-gl`), enrich `arara-city.ts` / `arara-mesh.ts` coastal favela density, 3D layered parallax, and dynamic city events, add Windows browser auto-detection fallback to `visual-qa.mjs`, and migrate athlete unit tests to `arara-athlete.test.ts`.

### Problems Faced & Fixes
1. **Left backpack strap (`tails`) rigid horizontal peg & segmented stair-stepping**:
   - *Cause*: Initial `tails` used a single flat box rotated by `-1.38` rad (`~ -79°` horizontal) with wide lateral Z splay (`k * 0.36 + wave * 0.22`). An intermediate 3-segment curve used positive `rx` rotations while offsetting `z` positively, causing segments to tilt opposite to the curve offset.
   - *Fix*: Rebuilt each `!rival` backpack strap in `game/src/character/arara-athlete.ts` as a continuous 3-segment curved ribbon using negative `rx` angles (`-0.20`, `-0.45`, `-0.72`) matching `+Z` offsets (`0.011`, `0.044`, `0.098`) anchored at the backpack base, animated smoothly with velocity drag and wind flutter.
2. **Lower-back skin gap between jacket hem and pants**:
   - *Cause*: The inner `skin` torso cylinder (`y = 0.21`, length `0.39`) extended down to `y = 0.015` with radius `0.145`, poking out behind the curved pelvis oval (`z = 0.141` at `y = 0.056`) below the undershirt hem.
   - *Fix*: Raised the `skin` torso sleeve bottom to `y = 0.23`, added an overlapping `pants` waistband collar up to `y = 0.1325`, overlapped the `chalk` undershirt (`0.085..0.160`) and `hero` jacket hem (`0.120..0.250`), and extended `rival` shirt/belt coverage cleanly.
3. **Athlete draw-call & triangle budget (`14` outline DCs -> `1` `SkinnedMesh` outline DC)**:
   - *Cause*: Separate inverted-hull outline `Mesh` instances per articulated limb doubled draw calls (`28` main+outline DCs, `42` with shadow pass) and risked exceeding `8,000` tris with duplicated geometry, while `race-pipeline.test.ts` requires `> 10` `castShadow` meshes.
   - *Fix*: Converted articulated body joints to `THREE.Bone`s keeping `12` `castShadow` meshes (`> 10`), merged all outline hulls into a single `THREE.SkinnedMesh` (`1 DC` with `setOutlineEnabled(bool)` toggle), reduced sphere/cylinder tessellation (`<= 8,000` tris total), added `steppedAnimation15Fps` (`Math.floor(t * 15) / 15` pose quantization at `15 Hz` with `60 Hz` root/shadow motion), added all 11 stylized parkour/trick poses (`run`, `jump`, `slide`, `vault`, `wall_run`, `wall_kick`, `flip`, `grind`, `roll`, `stumble`, `qte_signature`), and added `setBeatPulse(amount)` modulating headphone/backpack lamp emissive intensity.
4. **`RacePipeline` `high` tier frame-time bottleneck (`27.8 ms` -> `14.0 ms` p95)**:
   - *Cause*: `high` tier ran `4x` MSAA on an `RGBA16F` `EffectComposer` target alongside half-resolution `HalfFloatType` `generateMipmap` bloom.
   - *Fix*: Configured `high` tier to use `2x` MSAA (`4x` reserved for `ultra`) and switched `BloomOutput` in `game/src/render/race-pipeline.ts` to quarter-resolution (`w >> 2`, `h >> 2`) `UnsignedByteType` with `[0..8]` HDR scaling (`* 0.125` extract / `* 8.0` grade) and adjusted LOD taps (`0.35`, `1.7`, `3.1`), dropping `high` p95 on `--native-gl` from `27.8 ms` (`114 DC`) to `14.0 ms` (`91 DC`, `110.86 fps`).
5. **City density, 3D parallax, dynamic events & Windows QA fallback**:
   - *Fix*: Added `Batch` helpers (`stencil`, `acUnit`, `waterTank`, `ridge`) in `game/src/render/arara-mesh.ts` with zero per-frame allocations; upgraded `street(b, start, variant)` in `game/src/render/arara-city.ts` with variant-driven asymmetric facades, rooftop props, street-art murals, 3D layered coastal/Sugarloaf ridges (`sugarloafParallax`), and zero-GC dynamic helpers (`createFlyingMacaws`, `createCableCar`, `createAnimatedClotheslines`); added Windows Chrome/Edge/Playwright auto-detection fallback to `game/scripts/visual-qa.mjs`; added `game/src/character/arara-athlete.test.ts`.
