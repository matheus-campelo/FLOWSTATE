# Spec de Modalidade — Parkour

## Experimento de abertura · Voo da Arara

O [percurso de 360 m](../../04-production/m0-voo-da-arara.md) tem largura de 11,2 m. Arrastar um quarto da tela pede 3 m de deslocamento relativo ao ponto de toque. O movimento lateral tem limite de 11 m/s no chão e 56% dessa velocidade no ar. Ao soltar, o atleta termina o deslocamento pedido. O toque seguinte usa a posição atual como referência. O teclado usa o mesmo controle com A/D ou as setas. Puxar para cima salta e para baixo desliza ou acelera a descida. O jogo aceita a correção horizontal durante o gesto vertical.

Na [iteração de manobras](../../04-production/voo-m0/candidato.md), a claraboia admite desvio ou transposição automática. No centro, ↑ entre 17 m e 19,56 m, antes da frente de contato, prepara o speed vault. O apoio válido vale 100 em risco. A saída mantém a sequência. Cancelar com outro salto perde esse valor. O próximo elo tem 5,5 s para ocorrer. A 12 m/s, até a frente do toldo são cerca de 4,88 s desde o apoio. Não há barra obrigatória nesse intervalo.

A tinta rosa desce ao mercado. ↓ antes da frente do toldo deve durar até a saída. O aviso leva em conta a velocidade e os 650 ms do deslize. A saída limpa confirma 340 com o vault. O meio continua livre. A tinta turquesa leva ao mural. O contato pode ser corrigido depois dos 64 m. Na parede, ↑ entre 79 m inclusive e 83,5 m exclusive solta o atleta na diagonal. Há até 170 ms de antecipação. Uma puxada para baixo durante a descida, a até 4,65 m de altura no referencial da pista, prepara a rolagem. Com o vault, o pouso na ponte confirma 840 ou 1.200 com rolagem. Na falha a marquise recebe o atleta, a tentativa perde o valor pendente e a corrida prossegue.

Aos 178,7 e 280,8 m, a assistência preserva a travessia. A tinta marca a janela manual de 120 ms, limitada a 1,5–2,4 m de extensão. Cada pouso válido no telhado de destino vale 450. Um mergulho de volta à própria rampa não rende Flow. O melhor impulso ativo prevalece, com teto de 24 m/s. O arco decide pelo instante de passagem interpolado. Pausa congela os dois atletas. A revanche repete a semente.

## Referência de três faixas · `?classic=1`

> Expansão oficial da modalidade de abertura (**M0**) conforme [TEMPLATE-modality.md](../../templates/TEMPLATE-modality.md) e [02-modalities-spec.md](../02-modalities-spec.md). Os números desta spec refletem diretamente o perfil implementado em [`PARKOUR_PROFILE`](../../../game/src/modes/parkour/parkour-profile.ts), a curva em [`difficulty-curve.ts`](../../../game/src/core/difficulty-curve.ts) e a biblioteca [`parkour-chunks.ts`](../../../game/src/modes/parkour/parkour-chunks.ts).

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
