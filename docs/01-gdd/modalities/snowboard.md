# Spec de Modalidade — Snowboard

> **M2 — Montanha Alpina** · Zona 4 do ciclo FLOWSTATE integrada ao motor contínuo unificado (`ZoneDirector` + `SnowboardRace` + `SnowboardCourse` + `SurfSnowRig` + `SnowboardScenery` + `AdaptiveMusicMixer` 126 BPM).

## 1. Identidade e Sensação (Game Feel)
- **Referência de sensação:** alta velocidade, amplitude alpina e *edge carving* agressivo — transição contrastante entre gelo veloz, neve fofa com spray e kickers de grande amplitude com *Backflip*, *360°* e *Grabs*.
- **Bioma associado:** **Montanha Alpina (`SNOWBOARD_PALETTE`)** — céu índigo/violeta em bandas (`0xa6c4ff → 0x181c54`), encostas branco-azulado gelo, bandeiras de slalom vermelho neon (`0xff1e4d`), pinheiros verde-escuro chapados, placas de gelo ciano translúcido e sombras violeta (`0x4b2b7a` / `0x351d62` — nunca preto puro).
- **Velocidade base / máxima:** `19 m/s` (base) → `30 m/s` (máxima), modulada pelas superfícies físicas da pista (`snow_powder 0,85×`, `ice_patch 1,18×`) e `Overdrive` (`+3,0 m/s`).

### Parâmetros Físicos Implementados (`SNOWBOARD_PROFILE`)
| Parâmetro | Valor | Função no Feel / Contrato |
|---|---|---|
| Controle lateral (`steeringModel`) | `continuous_carve` | *Edge carving* responsivo em 1 mão |
| Resposta lateral (`lateralResponseSec`) | `0,16 s` | Carving agressivo (aderência reduzida para `0,45×` no gelo) |
| Largura de pista (`SNOWBOARD_EDGE`) | `11,2 m` (`[-5,6; +5,6]`) | Encosta larga com slaloms, trilhos e vão de pinheiros |
| Velocidade base / máxima | `19 m/s` / `30 m/s` | Maior velocidade nominal das 4 zonas |
| Impulso vertical (`jumpVelocityMps`) | `14,5 m/s` | Salto alpino e kickers (`×1,14` em rampa) |
| Gravidade (`gravityMps2`) | `33 m/s²` | Aterrissagem firme e leitura de rotação |
| Fast-fall (`fastFallGravityMultiplier`) | `2,7×` | *Stomp* rápido no ar |
| Coyote time / Input buffer | `0,10 s` / `0,17 s` | Perdão de borda e buffer de ações |
| Dutch angle máximo (`dutchAngleMaxDeg`) | `±6,5°` | Inclinação de câmera proporcional ao *edge carve* |
| Pouso torto (`SNOWBOARD_CROOKED_LANDING_THRESHOLD_SEC`) | `> 0,08 s` | Manobra inacabada no pouso gera `Bail` (quebra apenas `pendingFlow`) |
| Invulnerabilidade pós-transição | `1,2 s` | Proteção imediata + ambientação segura (`0..108 m`, `~5,7 s`) |

### Métricas Derivadas de Solvabilidade
- **Tempo de voo base:** $t_{\text{air}} = \frac{2 \cdot 14{,}5}{33} = 0{,}8788\text{ s}$
- **Altura máxima base:** $H_{\max} = \frac{14{,}5^2}{2 \cdot 33} = 3{,}186\text{ m}$ (`85% = 2,708 m`)
- **Fenda máxima segura ($G_{\max}$):** `11,12 m` (`19 m/s`), `14,60 m` (`24,5 m/s`), `18,08 m` (`30 m/s`)
- **Espaçamento mínimo seguro ($S_{\min}$):** `7,79 m` (`19 m/s`), `9,68 m` (`24,5 m/s`), `11,40 m` (`30 m/s`)

## 2. Mapeamento de Controles
| Gesto Mobile (1 mão em retrato) | Ação no Solo / Corrimão | Ação no Ar |
|---|---|---|
| Swipe / Arraste Esquerda–Direita | *Edge Carve* contínuo (`0,16 s`, `50 pts / 0,50 s`); encaixe em `grind_rail` | `swipe_left` = **360° Spin** (`90 pts`, `0,36 s`) · `swipe_right` = **360° Cab** (`90 pts`, `0,36 s`) |
| Swipe Cima | **Snow Ollie** (`45 pts`) ou **Alpine Kicker** em rampa (`80 pts`) | **Backflip** (`95 pts`, `0,38 s`) |
| Swipe Baixo | **Tuck Boost** aerodinâmico (`0,85 s`, `45 pts`, `+2,4 m/s`) | *Stomp* / fast-fall (`-14 m/s`) |
| Hold (`hold_start` → `hold_end`) | — | **Indy Grab** (`80 pts`), promovido a **Method Grab** (`95 pts`) após `0,22 s` |
| Tap | — | **Method Grab** (`85 pts`, `0,30 s`) |

## 3. Mecânica de Transição
- **Entrada (`Surf → Snowboard` — `"FREEZE!"`):**
  - `ZoneDirector` emite `transition:prepare` ~`15 s` antes do portal para pré-aquecer `SnowboardScenery` (`prewarmZone('snowboard')`).
  - No portal de arcos glaciais, dispara o QTE cinético não-letal `"FREEZE!"` (`transition_freeze`, gesto `hold_end`, `0,75 s`, `timeScale 0,58`).
  - **Acerto:** `45 ms` hit-stop, `+340` Flow bônus, explosão cristalina (`triggerFreeze()`), extensão do `ComboChain` e lançamento no corrimão de gelo elevado (`x = 2,6, y = 2,3`).
  - **Erro/Timeout (não-letal):** `bonus = 0`, jogador pousa na encosta segura (`x = 0, y = 0`), sem morte.
- **Saída (`Snowboard → Parkour` — `"DROP!"`):**
  - Viaduto alpino em `334..360 m` dispara `"DROP!"` (`swipe_down`, `0,75 s`, `timeScale 0,58`), devolvendo o atleta aos telhados do Rio com velocidade e `ComboChain` preservadas (`triggerDrop()`).

## 4. Obstáculos, Superfícies e Interações Exclusivas
| Tipo | Leitura Visual | Interação / Resposta |
|---|---|---|
| `snow_groomed` | Pista branco-azulado com bordas sombreadas | Aderência e velocidade padrão (`1,0×`) |
| `snow_powder` | Banco de neve fofa elevado e branco | Reduz velocidade para `0,85×` (`0,92×` grip) + spray cartoon de neve |
| `ice_patch` | Placa ciano brilhante especular | Acelera para `1,18×` e reduz aderência lateral para `0,45×` |
| `slalom_gate` | Pórtico duplo com bandeira vermelho neon | Não-letal: passar dentro premia **Slalom Carve** (`60 pts` + `+1,5 m/s`) |
| `grind_rail` | Corrimão alpino ciano brilhante (`rail_glow`) | Snap magnético → **Rail Grind** (`65 pts` + `+2,2 m/s`) |
| `tree` / `rock` | Pinheiros em 3 cones verde-escuro / rocha ardósia | Hitbox *player-favorable* (`-0,14 m` X, `-0,12 m` Z); contorno externo = *stumble* |
| Atalho Escondido (`snow_pine_gap_shortcut`) | Pista de moedas guiando ao vão estreito entre pinheiros (`s = 190..234`, `x ∈ [3,5; 5,25]`) | Kicker + corrimão elevado (`+280` Flow, `ATALHO!`) |
| Overdrive Raro (`boost_pickup`) | Orbe dourado/vermelho em `s = 258` (clímax) | `5,0 s` de invulnerabilidade + `+3,0 m/s` + pulso de FOV (`+4,5°`), com aviso `<= 1,2 s` |

## 5. Feedback Audiovisual
- **Câmera (FOV / inclinação):** FOV dinâmico `60°–72°`, *dutch angle* `±6,5°` no *edge carve*, tracking suave em `SNOWBOARD_SLOPE = 0,08`, pulso de FOV e tela em `Overdrive`.
- **VFX HQ / Trails & Personagem:** `SurfSnowRig` em modo `'snowboard'` (`<= 2 DC`, `< 1.400` tris, base laranja neon + fixações duck-stance) acoplado ao `AraraAthlete` (`poseSnowboard`), nuvens de spray (`48` instâncias), estilhaços glaciais `"FREEZE!"` (`24` instâncias), explosão do viaduto `"DROP!"` (`24` instâncias), rastro de tinta e speed-lines.
- **Camada de Áudio (`126 BPM`):** `AdaptiveMusicMixer` executa crossfade quantizado ao compasso para o stem `snowboard` (`electro_guitar`: power-chord em dente-de-serra + lead quadrado no contratempo sobre `drums_bass`), mantendo `ON BEAT +25%` e pulso `--beat`.
