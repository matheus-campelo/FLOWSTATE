# Spec de Modalidade — Parkour

## Motor unificado · Voo da Arara (M0 em validação)

O [percurso de 360 m](../../04-production/m0-voo-da-arara.md) tem largura de `11,2 m` (`EDGE = 5,6`) sobre a base contínua única (`game/src/main.ts` → `playArara`; o fork legado `?classic=1` foi aposentado). Arrastar um quarto da tela pede `3 m` de deslocamento relativo ao ponto de toque (`11 m/s` no chão, `62%` no ar) sem apagar swipes diagonais lentos e filtrando micro-tremor vertical em curva contínua. Pequenas correções usam [ganho progressivo](../../04-production/m0-intencao.md) e as puxadas verticais são medidas separadamente da direção lateral. Teclado (A/D ou setas, `W`/`↑`/`Espaço`, `S`/`↓`, `Shift`/`E`, `F`) usa o mesmo vocabulário unificado (`swipe_*`, `tap`, `hold_start`, `hold_end`).

- **Bifurcação e abismo central (`53–106 m`):** o vão central aberto (`ABYSS_LEFT = 0,5`, `ABYSS_RIGHT = 2,2`) separa o mercado baixo (`[-5,6; 0,5]`) da rampa e mural (`[2,2; 5,6]`), revelando o viaduto e o trem abaixo.
- **Wall-run contínuo + Wall-Kick:** entrada contínua tolerante em `s ∈ [58, 76]`, `x ≥ 2,85`, `y ≥ 0,35`; saída com alvo pintado no mural (`s ∈ [75, 84]`, bico/asa de arara) e **Wall-Kick** calibrado para aterrissar na passarela (`+2,5 m/s` e `Voo da Arara`). Sem salto a tempo, a rede e a marquise amortecem com *soft stumble* (`-2 m/s` por `1 s`).
- **Saída do corrimão e da tirolesa.** Puxar para cima salta com impulso. Puxar para baixo solta o apoio, acelera a descida e, dentro da altura de rolamento, emenda o pouso à cadeia. O encaixe consome qualquer pedido de rolamento anterior. Sem gesto, a extremidade física encerra a manobra, mesmo com variação de velocidade. O skate experimental não herda o rolamento.
- **Manobras ativas, cadeia aberta & QTEs não-letais:** claraboias aceitam **Speed Vault** por toque ou salto em `dz ∈ [-1,65; -0,20] m`, com até `170 ms` de antecipação (contato passivo dá apenas *soft stumble*, nunca morte), **Bounce Awning** quica elasticamente para cima (`vy = 14,5 m/s`), **Grind Rail** e **Zip Cable** encadeiam velocidade, e o primeiro flick lateral no ar executa `Giro 360°`. Puxar para baixo na descida até `1,45 m` do chão inicia `Rolamento` na aterrissagem e mantém a cadeia aberta até o fim do deslize. Uma queda no corrimão ou na lona também mantém a cadeia aberta. Todas as ações empilham na `ComboChain` (`D → S+`, `1×–8×`, `ON BEAT +25%` a `126 BPM`) com **cash-in** no pouso limpo e **bail** apenas de `pendingFlow` no tropeço. Rampas `178,7 m` e `280,8 m` exigem salto manual no topo. QTEs cinéticos não-letais (`train_pass`, `mural_exit`, `abyss_leap`, `shortcut_overtake`) aplicam `timeScale` reduzido e premiam acertos com hit-stop de `45 ms` + Flow sem nunca punir erro/timeout com morte.
- **Linhas e resposta da cidade.** No mural, tocar no aviso de saída ou puxar para cima impulsiona o atleta para a passarela. Na linha baixa do mercado o aviso pede passagem por baixo. A lona cede e se recupera quando o atleta cai sobre ela. O tanque só concede o raspão depois de ultrapassado com folga lateral, inclusive em baixa velocidade.
- **Rejogabilidade & disputa:** a volta 0 traz duelo determinístico de 360 m; a partir da volta 1, `courseAt(seed, lap)` alterna entre `64` variações procedurais mantendo a rival adaptativa ativa além de `378 m`.

### M0b · experiência isolada

A [linha de 278 m](../../04-production/m0b.md) é acessível com `?m0b=1`. Usa o mesmo atleta, a mesma intenção por toque e o mesmo combo. No alto da rampa à direita, saltar com impulso e pousar no desenho prolonga a sequência até o próximo ollie. Se a parábola cruzar o trilho na descida, entra em grind. A linha baixa e o pouso impreciso também chegam ao fim. Este teste não habilita zona completa, progressão ou recordes no jogo padrão.

> Contrato de referência agnóstico de engine em [`PARKOUR_PROFILE`](../../../game/src/modes/parkour/parkour-profile.ts), [`difficulty-curve.ts`](../../../game/src/core/difficulty-curve.ts), [`combo-chain.ts`](../../../game/src/core/combo-chain.ts), [`kinetic-qte.ts`](../../../game/src/core/kinetic-qte.ts) e [`parkour-chunks.ts`](../../../game/src/modes/parkour/parkour-chunks.ts).

---

> **Histórico.** As seções numeradas abaixo registram a especificação do perfil de três faixas para as fixtures de solvabilidade. Para o jogo ativo vale o motor contínuo descrito acima.

## 1. Identidade e Sensação (Game Feel)
- **Referência de sensação:** seco, responsivo e vertical — inspirado em *Subway Surfers* (leitura instantânea de 3 faixas) com atitude rítmica e energia cartoon de *Hi-Fi Rush* / *Jet Set Radio*. É a modalidade de entrada do FLOWSTATE: ensina toda a gramática de gestos sem tutorial textual.
- **Bioma associado:** **Urbano Vertical** — telhados, becos, andaimes, unidades de ventilação e outdoors. Paleta saturada (céu ciano chapado, concreto claro, perigo em vermelho/laranja vibrante, sombra colorida índigo — nunca preto puro).
- **Velocidade base / máxima:** `14 m/s` (base) → `24 m/s` (máxima), escalando em ciclos **sawtooth** por distrito.

### Parâmetros Físicos Implementados (`PARKOUR_PROFILE`)
| Parâmetro | Valor | Função no Feel / Contrato |
|---|---|---|
| Controle lateral (`lateralMode`) | `discrete_lanes` (3 faixas) | Leitura imediata e precisa no polegar |
| Largura de faixa (`laneWidthMeters`) | `2,2 m` | Alinhada ao enquadramento retrato 9:16 |
| Troca de faixa (`laneSwitchDurationSec`) | `0,12 s` | Resposta mais seca entre as 4 modalidades |
| Velocidade base / máxima | `14 m/s` / `24 m/s` | Escala progressiva nos ciclos sawtooth |
| Impulso vertical (`jumpVelocityMps`) | `13,5 m/s` | Arco ágil e legível |
| Gravidade (`gravityMps2`) | `34 m/s²` | Aterrissagem rápida, sem flutuação excessiva |
| Fast-fall (`fastFallGravityMultiplier`) | `2,8×` | Queda imediata ao deslizar para baixo no ar |
| Coyote time (`coyoteTimeSec`) | `0,10 s` (100 ms) | Perdão ao saltar logo após deixar a borda |
| Input buffer (`inputBufferSec`) | `0,17 s` (170 ms) | Executa gestos antecipados ao pousar/finalizar ação |
| Duração do slide (`slideDurationSec`) | `0,65 s` | Passagem limpa sob vigas aéreas (`high_beam`) |
| Wall-run máximo (`wallRunDurationSec`) | `1,6 s` | Sustentado com `hold` em parede marcada |
| Comprimento do jogador (`playerLengthMeters`) | `0,8 m` | Base `L_p` usada no cálculo de solvabilidade |
| Tempo de reação (`t_react` base / pico) | `0,25 s` / `0,22 s` | Base para espaçamento mínimo entre linhas |
| Margem de segurança de fenda | `0,72` (72%) | Impede saltos no limite pixel-perfect |
| Soft stumble (`softStumbleToleranceMeters` / janela) | `< 0,18 m` / `3,0 s` | Raspagem lateral não mata de imediato; 2ª em 3 s é morte justa (`double_stumble`) |
| Hit-stop (perfeito / escudo) | `0,045 s` / `0,080 s` | Impacto cinético em `dt` (nunca frames fixos) |
| Near-miss (`nearMissDistanceMeters`) | `0,35 m` | Recompensa passagem rente sem colisão |
| Invulnerabilidade pós-transição | `1,2 s` | Proteção imediata na chegada/revive |

### Métricas Derivadas de Solvabilidade
- **Tempo de voo:** $t_{\text{air}} = \frac{2 \cdot 13{,}5}{34} = 0{,}794\text{ s}$
- **Altura máxima do salto:** $H_{\max} = \frac{13{,}5^2}{2 \cdot 34} = 2{,}68\text{ m}$ (supera barreiras baixas de `1,0–1,2 m` com folga)
- **Fenda máxima segura** ($G_{\max}(v) = \max(2{,}0;\; 0{,}72 \cdot v \cdot t_{\text{air}} - L_p)$):
  - a `14 m/s`: `7,21 m`
  - a `19 m/s`: `10,06 m`
  - a `24 m/s`: `12,92 m`
- **Espaçamento mínimo seguro** ($S_{\min}(v) = v \cdot (t_{\text{react}} + 0{,}12)$):
  - a `14 m/s`: `5,18 m`
  - a `19 m/s`: `6,75 m`
  - a `24 m/s`: `8,16 m`
- Os chunks curados impõem espaçamento mínimo ≥ `9,0 m` e fendas ≤ `6,4 m`, garantindo 100% de rotas vencíveis em todo o espectro `14–24 m/s` (validado pelo simulador CI a 60 Hz × 10.000 combinações).

## 2. Mapeamento de Controles
| Gesto Mobile | Ação no Solo | Ação no Ar |
|---|---|---|
| Swipe Esquerda/Direita | Troca de faixa seca (`0,12 s`); engata wall-run automático ao encostar em `wall_run_panel` | Ajuste aéreo de faixa (`0,12 s`); engata wall-run ao abordar painel lateral |
| Swipe Cima | Salto curto (`13,5 m/s`, `t_air = 0,794 s`); em `vault_box`, executa **vault automático** ao abordar pela frente/topo | Consome coyote time (`100 ms`) ou armazena salto antecipado no input buffer (`170 ms`) |
| Swipe Baixo | **Slide / rolamento** (`0,65 s`) para passar sob `high_beam` | **Fast-fall** imediato (`2,8×` gravidade) para pousar rápido e encadear o próximo gesto |
| Tap / Hold | **Hold** em parede marcada (`wall_run_panel`) estende o wall-run até `1,6 s`. `double_tap` (overdrive/escudo) já está estruturado no contrato (`DEFAULT_CONTROL_CONFIG.doubleTapEnabled = false` no M0; entra no M1/M3). | **Hold** mantém prontidão para engate/extensão de wall-run em contato lateral |

*(Em desenvolvimento desktop, as setas / WASD e Barra de Espaço disparam o mesmo vocabulário unificado de gestos no ring buffer.)*

## 3. Mecânica de Transição
- **Entrada (como o jogador entra nesse esporte):**
  - No **M0**, a corrida já abre em Parkour diretamente na pista (FTUE < 5 s, 1 toque para correr).
  - No ciclo completo (**M2**), o retorno de Snowboard → Parkour ocorre no viaduto/teleférico com a onomatopeia **"DROP!"** caindo direto nos telhados urbanos.
- **Saída (como transita para o próximo):**
  - **No M0 (portal de distrito sawtooth):** a cada ciclo de **35–36 s** (janela de projeto 35–40 s: distrito 0 com `6 s` de intro segura + `20 s` de escala + `10 s` de clímax; distritos seguintes com `5 s` de respiro pós-portal + `20 s` de escala + `10 s` de clímax), o corredor atravessa o **portal visual de próximo distrito** (`pk_portal_district`, `32 m`, `isDistrictPortal: true`), seguido pelo trecho seguro de respiro (`pk_breather_safe`, `40 m`, `isSafeBreather: true`, ~`5 s` sem obstáculos letais). Cada novo distrito eleva piso e teto de velocidade/densidade.
  - **A partir do M1 (Parkour → Skate):** transição coreografada de ~`5 s` rompendo um outdoor gráfico (**"CRASH!"**) → rampa de concreto → montagem direta no skate sem parar.
- **Bônus de transição perfeita:**
  - **Transição nunca mata** — no pior caso, apenas reduz velocidade momentânea.
  - Janela de timing perfeito (M1+): pontua Flow extra, dispara **hit-stop de `45 ms`**, explosão VFX HQ com onomatopeia **"CRASH!"** e incrementa o multiplicador do Style Rank (`D → S+`, `1×–8×`).
  - Assistência pós-transição: **`1,2 s` de invulnerabilidade** + **`5–8 s` de ambientação segura** (telemetria acompanha mortes pós-transição com alerta se > 15%).

## 4. Obstáculos e Interações Exclusivas
Todos os obstáculos declaram `visualCue` geométrico além da cor (acessibilidade — nunca depender só de cor) e as moedas-guia (`isBreadcrumb: true`) desenham arcos de salto, linhas de slide e diagonais de troca de faixa.

| Tipo (`ObstacleKind`) | Leitura Visual (`visualCue`) | Resposta Correta | Erro / Morte Justa |
|---|---|---|---|
| `vault_box` | Bloco chunky urbano (`arrows_up`) | **Vault automático** ao abordar pela frente/topo (ou salto) | Raspagem lateral < `0,18 m` = soft stumble |
| `low_barrier` | Barreira baixa listrada (`arrows_up` / `stripes`) | Swipe cima (salto) | Tropeço (`low_obstacle_trip`) ou soft stumble lateral |
| `high_beam` | Viga/duto aéreo suspenso (`arrows_down`) | Swipe baixo (slide `0,65 s`) | Colisão aérea (`overhead_collision`) |
| `full_wall` | Muro/bloco total da faixa (`stripes`) | Swipe esquerda/direita para faixa livre | Impacto frontal (`frontal_collision`) ou 2ª raspagem (`double_stumble`) |
| `gap` | Fenda entre telhados (≤ `6,4 m` nos chunks M0) | Salto com coyote (`100 ms`) ou wall-run lateral | Queda (`gap_fall`) |
| `wall_run_panel` | **Superfície/parede exclusiva** marcada com chevrons laterais (`chevron_side`) | Swipe lateral / contato + **hold** estende até `1,6 s` sobre fendas ou muros | Soltar cedo sobre fenda pode causar `gap_fall` |

### Biblioteca Curada de Chunks (`parkour-chunks.ts`)
- **15 chunks curados** (`pk_01_intro_vault` até `pk_15_district_climax`, bandas de dificuldade `0` a `3`, comprimentos de `36 m` a `54 m`):
  - **Banda 0 (intro):** `pk_01_intro_vault`, `pk_02_intro_slide`
  - **Banda 1 (baixa):** `pk_03_intro_lane_shift`, `pk_04_rooftop_gap_pair`, `pk_05_dual_low_hurdles`, `pk_06_wallrun_left_gap`
  - **Banda 2 (média):** `pk_07_wallrun_right_wall`, `pk_08_vault_to_slide`, `pk_09_vent_corridor`, `pk_10_split_choice`, `pk_11_zigzag_towers`
  - **Banda 3 (clímax):** `pk_12_skyline_jump_chain`, `pk_13_acrobatic_gauntlet`, `pk_14_twin_wallrun`, `pk_15_district_climax`
- **Chunks estruturais:** `pk_portal_district` (`32 m`, portal visual de distrito) e `pk_breather_safe` (`40 m`, respiro seguro pós-portal).

## 5. Feedback Audiovisual
- **Câmera (FOV / inclinação):** câmera 3/4 média-alta calibrada para leitura clara de 3 faixas × 3 alturas em retrato `9:16` (`baseHeightMeters: 5,6 m`, `baseDistanceMeters: 8,4 m`, `lookAheadMeters: 16 m`). FOV dinâmico entre **`60°` e `72°`** escalado pela velocidade (`12–28 m/s`). **Dutch angle: `0°`** em Parkour (estabilidade de leitura na abertura). Inclui antecipação lateral suave e punch exponencial em impacto, stumble e travessia de portal.
- **VFX HQ / Trails & Personagem:**
  - Toon shader 2–3 bandas com sombra índigo + rim light e contorno inverted hull com LOD dentro do orçamento de `≤ 150` draw calls.
  - Sombra blob/decal diretamente sob o corredor para leitura de altura no salto.
  - Protagonista urbano estilizado (jaqueta saturada, fone over-ear grande, tênis chunky, cabelo angular) com squash & stretch e **toggle de animação stepped ~15 fps** sobre simulação/câmera a 60 Hz (disponível no menu de debug/presets do M0).
  - Moedas-guia brilhantes em parábola/diagonal e linhas/portais luminosos nos marcos de distrito.
- **Camada de Áudio:**
  - **M0:** WebAudio 100% sintetizado com variação de pitch (`jump`, `vault`, `slide`, `wall_run_start`, `land`, `coin`, `stumble`, `death`, `district_portal`) respeitando teto de 24 vozes.
  - **M1+:** stem vertical `parkour` (funk-rock a **126 BPM**) sincronizado à base de bateria+baixo com callbacks de batida pulsando o fone over-ear do avatar e janela **ON BEAT +25%** (sem punir quem joga sem fone).
- **Feedback Háptico:** integrado via `CapacitorHapticsProvider` (`IHapticsProvider`) com `@capacitor/haptics` no nativo e fallback leve/no-op na web.
