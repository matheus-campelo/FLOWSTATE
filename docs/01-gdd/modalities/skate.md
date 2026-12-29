# Spec de Modalidade — Skate

> Expansão oficial da segunda modalidade (**M1**) conforme [TEMPLATE-modality.md](../../templates/TEMPLATE-modality.md), [02-modalities-spec.md](../02-modalities-spec.md) e [art-bible.md](../../02-art-and-audio/art-bible.md). Os parâmetros abaixo refletem diretamente [`SKATE_PROFILE`](../../../game/src/modes/skate/skate-profile.ts) e [`skate-chunks.ts`](../../../game/src/modes/skate/skate-chunks.ts).

## 1. Identidade e Sensação (Game Feel)
- **Referência de sensação:** cadenciado, elástico, com arcos amplos e grind magnético — velocidade média acima do Parkour, inspiração em *Hi-Fi Rush* + *Jet Set Radio* + fluidez de descida urbana. A sensação contrasta com o Parkour seco: ollie carregável com big air em rampas e encadeamento rítmico em corrimões.
- **Bioma associado:** **Ladeira e Orla Urbana ao Pôr do Sol** — calçadão inclinado, rampas de concreto, corrimões de aço iluminados, quiosques e píeres. Paleta saturada em bandas de pôr do sol rosa/laranja, amarelo sol, magenta, turquesa e sombras longas roxas (nunca preto puro).
- **Velocidade base / máxima:** `16 m/s` (base) → `26 m/s` (máxima), escalando em ciclos **sawtooth** por distrito.

### Parâmetros Físicos Implementados (`SKATE_PROFILE`)
| Parâmetro | Valor | Função no Feel / Contrato |
|---|---|---|
| Controle lateral (`lateralMode`) | `discrete_lanes` (3 faixas) | Carve rápido e encaixe previsível em corrimões |
| Largura de faixa (`laneWidthMeters`) | `2,2 m` | Alinhada ao enquadramento retrato 9:16 |
| Troca de faixa (`laneSwitchDurationSec`) | `0,14 s` | Canônico (leve inércia acima dos `0,12 s` do Parkour) |
| Velocidade base / máxima | `16 m/s` / `26 m/s` | Sensação de embalagem em ladeira |
| Impulso vertical base (`jumpVelocityMps`) | `14,5 m/s` | Ollie elástico com arco mais generoso |
| Gravidade (`gravityMps2`) | `30 m/s²` | Big air legível sem perder precisão de pouso |
| Fast-fall (`fastFallGravityMultiplier`) | `2,6×` | Slam controlado no corrimão ou solo |
| Coyote time (`coyoteTimeSec`) | `0,10 s` (100 ms) | Perdão ao saltar na borda da rampa/píer |
| Input buffer (`inputBufferSec`) | `0,17 s` (170 ms) | Garante ollie/carve imediato ao pousar |
| Duração do crouch/manual (`slideDurationSec`) | `0,70 s` | Passagem fluida sob vigas aéreas (`high_beam`) |
| Wall-run máximo (`wallRunDurationSec`) | `0 s` | Desabilitado — substituído por `grind_rail` e `ramp` |
| Comprimento efetivo (`playerLengthMeters`) | `1,0 m` | Base `L_p` (skate + stance) para solvabilidade |
| Tempo de reação (`t_react` base / pico) | `0,25 s` / `0,22 s` | Base para espaçamento mínimo entre linhas |
| Margem de segurança de fenda | `0,72` (72%) | Evita saltos no limite pixel-perfect |
| Soft stumble (`softStumbleToleranceMeters` / janela) | `< 0,18 m` / `3,0 s` | Raspagem lateral não mata; 2ª em 3 s = `double_stumble` |
| Hit-stop (perfeito / escudo) | `0,045 s` / `0,080 s` | Punch cinético em `dt` (nunca frames fixos) |
| Near-miss (`nearMissDistanceMeters`) | `0,35 m` | Recompensa raspão limpo sem colisão |
| Invulnerabilidade pós-transição | `1,2 s` | Proteção imediata ao entrar vindo do Parkour |

### Constantes Auxiliares de Gameplay (`skate-profile.ts`)
| Constante | Valor | Uso |
|---|---|---|
| `SKATE_OLLIE_CHARGE_MAX_BONUS_MPS` | `4,5 m/s` | Bônus vertical máximo do ollie carregado via `hold` |
| `SKATE_OLLIE_CHARGE_DURATION_SEC` | `0,45 s` | Tempo de carga até 100% do bônus |
| `SKATE_RAMP_LAUNCH_MULTIPLIER` | `1,35×` | Multiplicador vertical de big air ao sair de `ramp` |
| `SKATE_GRIND_MAGNET_WIDTH_METERS` | `0,75 m` | Janela lateral magnética de encaixe em `grind_rail` |
| `SKATE_GRIND_SPEED_BONUS_MPS` | `1,8 m/s` | Ganho suave de fluxo durante o grind |

### Métricas Derivadas de Solvabilidade
- **Tempo de voo (ollie padrão):** $t_{\text{air}} = \frac{2 \cdot 14{,}5}{30} = 0{,}967\text{ s}$
- **Altura máxima (ollie padrão):** $H_{\max} = \frac{14{,}5^2}{2 \cdot 30} = 3{,}50\text{ m}$ (margem segura 85% = `2,98 m`, cobrindo barreiras de `1,1 m` com ampla folga)
- **Fenda máxima segura** ($G_{\max}(v) = \max(2{,}0;\; 0{,}72 \cdot v \cdot t_{\text{air}} - L_p)$):
  - a `16 m/s`: `10,14 m`
  - a `21 m/s`: `13,62 m`
  - a `26 m/s`: `17,10 m`
- **Espaçamento mínimo seguro** ($S_{\min}(v) = v \cdot (t_{\text{react}} + 0{,}14)$):
  - a `16 m/s`: `6,24 m`
  - a `21 m/s`: `7,88 m`
  - a `26 m/s`: `9,36 m`
- Os chunks curados mantêm fendas ≤ `8,6 m`, espaçamento interno entre linhas bloqueadoras ≥ `10,5 m` e bordas entre chunks ≥ `13,9 m`, validados a 60 Hz × **10.000 combinações** no CI (20.000 somando Parkour + Skate).

## 2. Mapeamento de Controles
| Gesto Mobile | Ação no Solo | Ação no Ar |
|---|---|---|
| Swipe Esquerda/Direita | Carve rápido (`0,14 s`); encaixe magnético (`0,75 m`) em `grind_rail` | Ajuste aéreo de faixa; busca encaixe magnético ao abordar corrimão |
| Swipe Cima | **Ollie elástico** (`14,5 m/s`, `t_air = 0,967 s`); em `ramp`, vira **big air** (`1,35×`) | Consome coyote time (`100 ms`) ou armazena ollie antecipado no input buffer (`170 ms`) |
| Swipe Baixo | **Manual / crouch** (`0,70 s`) sob `high_beam` mantendo combo | **Slam / fast-fall** (`2,6×` gravidade) para engatar grind com precisão |
| Tap / Hold | **Hold** carrega ollie até `+4,5 m/s` em `0,45 s` (soltar = salto maior) | **Hold** executa manobra aérea (**kickflip / grab**); soltar antes do pouso evita `bad_landing` |

## 3. Mecânica de Transição
- **Entrada (como o jogador entra nesse esporte):**
  - Chunk coreografado **`tr_parkour_to_skate`** (`80 m`, ~`5 s` a `16 m/s`, `isSafeBreather: true`, `transitionToModality: 'skate'`, `transitionOnomatopoeia: 'CRASH!'`).
  - O corredor atravessa um **outdoor rompível** (`breakable_billboard`, nunca letal) cobrindo as 3 faixas (`LANE_MASK.ALL`), caindo numa **rampa de concreto** larga direto no skate embalado, com arcos de moedas e `flow_orb` marcando o ponto de ápice.
- **Saída (como transita para o próximo):**
  - **No M1 (ciclo contínuo Parkour ↔ Skate):** chunk **`tr_skate_to_parkour`** (`84 m`, ~`5 s`, `isSafeBreather: true`, `transitionToModality: 'parkour'`, `transitionOnomatopoeia: 'DROP!'`), lançando o atleta por rampa + banner rompível de volta aos telhados urbanos.
  - **No ciclo completo (M2+):** píer no fim da orla onde o skate morfa em prancha com **"SPLASH!"** → Surf.
- **Bônus de transição perfeita:**
  - **Transição nunca mata** — no pior caso, apenas reduz velocidade momentânea.
  - Janela de timing perfeito: bônus de Flow, **hit-stop de `45 ms`**, explosão HQ **"CRASH!"** / **"DROP!"**, avanço de `StyleRank` (`D → S+`, `1×–8×`).
  - Assistência pós-transição: **`1,2 s` de invulnerabilidade** + **`5–8 s` de ambientação segura** (`sk_breather_safe`, `80 m`).

## 4. Obstáculos e Interações Exclusivas
Todos os obstáculos possuem `visualCue` geométrico acessível além da cor e moedas-guia (`isBreadcrumb: true`).

| Tipo (`ObstacleKind`) | Leitura Visual (`visualCue`) | Resposta Correta | Erro / Morte Justa |
|---|---|---|---|
| `ramp` | **Rampa de concreto** (`arrows_up`, `ramp_concrete`) | Decolar (big air `1,35×` com swipe cima / carga) | Elemento assistivo (nunca bloqueia) |
| `grind_rail` | **Corrimão de aço iluminado** (`rail_glow`, `rail_steel`) | Abordar na faixa ou carve magnético (`0,75 m`) para grind automático | Elemento assistivo (nunca bloqueia) |
| `low_barrier` | Barreira baixa urbana (`arrows_up`) | Ollie (swipe cima) | Tropeço (`low_obstacle_trip`) ou soft stumble lateral |
| `high_beam` | Pórtico/viga baixa da orla (`arrows_down`) | Manual / crouch (swipe baixo `0,70 s`) | Colisão aérea (`overhead_collision`) |
| `full_wall` | Quiosque / bloqueio total de faixa (`stripes`) | Carve para faixa livre | Impacto frontal (`frontal_collision`) ou `double_stumble` |
| `gap` | Fenda entre decks/píeres (≤ `8,6 m`) | Ollie ou rampa com coyote (`100 ms`) | Queda (`gap_fall`) |
| `breakable_billboard` | Outdoor rompível de transição (`arrows_up`) | Atravessar na transição (**"CRASH!"** / **"DROP!"**) | Nunca letal durante transição |

### Biblioteca Curada de Chunks (`skate-chunks.ts`)
- **15 chunks curados** (`sk_01_intro_ollie` até `sk_15_orla_climax`, bandas `0–3`, `44–64 m`):
  - **Banda 0 (intro):** `sk_01_intro_ollie`, `sk_02_intro_rail`, `sk_03_intro_ramp`
  - **Banda 1 (baixa):** `sk_04_crouch_under_boardwalk`, `sk_05_rail_lane_swap`, `sk_06_downhill_gap_pair`, `sk_07_kiosk_slalom`
  - **Banda 2 (média):** `sk_08_triple_line_choice`, `sk_09_ollie_crouch_combo`, `sk_10_twin_rails_wall`, `sk_11_sunset_zigzag`
  - **Banda 3 (clímax):** `sk_12_pier_deck_gaps`, `sk_13_boardwalk_gauntlet`, `sk_14_rail_to_big_air`, `sk_15_orla_climax`
- **Chunks estruturais:** `sk_portal_district` (`44 m`, portal de distrito), `sk_breather_safe` (`80 m`, respiro seguro ~`5 s`), `tr_parkour_to_skate` (`80 m`, `"CRASH!"`) e `tr_skate_to_parkour` (`84 m`, `"DROP!"`).

## 5. Feedback Audiovisual
- **Câmera (FOV / inclinação):** FOV dinâmico entre **`60°` e `72°`** escalado pela velocidade (`16–26 m/s`). **Dutch angle: `0°`** em Skate (preserva estabilidade nas leituras de corrimão e rampa em retrato `9:16`). Punch de câmera em big air, encaixe de grind e transição **"CRASH!"**.
- **VFX HQ / Trails:** faíscas gráficas em pool durante grind, linhas de velocidade em big air, confete/estilhaços cartoon no outdoor rompível e onomatopeias em pool com squash-and-stretch (`CRASH!`, `DROP!`, `GRIND!`).
- **Camada de Áudio:** stem musical `skate` (synth/guitarra sobre a base 126 BPM) com transição em crossfade sincronizado na batida; SFX sintetizados/pooled de rolamento no asfalto, pop do ollie, raspagem metálica do rail e impacto do outdoor rompível.
