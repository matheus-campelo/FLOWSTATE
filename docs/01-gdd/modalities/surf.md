# Spec de Modalidade — Surf

> **M2 — Arrebentação** · Zona 3 do ciclo FLOWSTATE integrada ao motor contínuo unificado (`ZoneDirector` + `SurfRace` + `SurfCourse` + `SurfSnowRig` + `SurfScenery` + `AdaptiveMusicMixer` 126 BPM).

## 1. Identidade e Sensação (Game Feel)
- **Referência de sensação:** fluido, arcos largos e leitura hidrodinâmica na parede da onda — a zona visualmente mais distinta do ciclo FLOWSTATE, equilibrando carving contínuo com o risco × recompensa do tubo oco.
- **Bioma associado:** **Arrebentação Costeira (`SURF_PALETTE`)** — céu em bandas amarelo-areia/água-marinha/turquesa/azul (`0xffd78a → 0x0b6fa4`), oceano turquesa/ciano elétrico, crista de espuma branca gráfica, acentos em coral quente (`0xff5a45`) e sol, e sombra costeira turquesa/índigo (`0x135a7a` / `0x124c6b` — nunca preto puro).
- **Velocidade base / máxima:** `16 m/s` (base) → `26 m/s` (máxima), com bônus de `Cutback`, `Wave Aerial`, `Tube Exit` e `Overdrive` (`+3,0 m/s`).

### Parâmetros Físicos Implementados (`SURF_PROFILE`)
| Parâmetro | Valor | Função no Feel / Contrato |
|---|---|---|
| Controle lateral (`steeringModel`) | `continuous_carve` | Carving hidrodinâmico contínuo em 1 mão |
| Resposta lateral (`lateralResponseSec`) | `0,18 s` | Inércia fluida de prancha na face da onda |
| Largura de pista (`SURF_EDGE`) | `11,2 m` (`[-5,6; +5,6]`) | Canal costeiro + parede inclinada da onda |
| Velocidade base / máxima | `16 m/s` / `26 m/s` | Ritmo fluido com picos de aceleração |
| Impulso vertical (`jumpVelocityMps`) | `13,5 m/s` | `Lip Hop` e `Wave Aerial` (`×1,12` na crista/kicker) |
| Gravidade (`gravityMps2`) | `28 m/s²` | Gravidade reduzida para arco aéreo amplo |
| Fast-fall (`fastFallGravityMultiplier`) | `2,4×` | Descida rápida ao deslizar no ar |
| Coyote time / Input buffer | `0,10 s` / `0,17 s` | Perdão de borda e buffer de ações |
| Dutch angle máximo (`dutchAngleMaxDeg`) | `±7,0°` | Inclinação acentuada nas curvas na parede |
| Pouso torto (`SURF_CROOKED_LANDING_THRESHOLD_SEC`) | `> 0,08 s` | Manobra inacabada no pouso gera `Bail` (quebra apenas `pendingFlow`) |
| Invulnerabilidade pós-transição | `1,2 s` | Proteção imediata + ambientação segura (`0..96 m`, `~6,0 s`) |

### Métricas Derivadas de Solvabilidade
- **Tempo de voo base:** $t_{\text{air}} = \frac{2 \cdot 13{,}5}{28} = 0{,}9643\text{ s}$
- **Altura máxima base:** $H_{\max} = \frac{13{,}5^2}{2 \cdot 28} = 3{,}254\text{ m}$ (`85% = 2,766 m`)
- **Fenda máxima segura ($G_{\max}$):** `10,21 m` (`16 m/s`), `13,68 m` (`21 m/s`), `17,15 m` (`26 m/s`)
- **Espaçamento mínimo seguro ($S_{\min}$):** `6,88 m` (`16 m/s`), `8,72 m` (`21 m/s`), `10,40 m` (`26 m/s`)

## 2. Mapeamento de Controles
| Gesto Mobile (1 mão em retrato) | Ação no Solo / Parede da Onda | Ação no Ar |
|---|---|---|
| Swipe / Arraste Esquerda–Direita | Carving contínuo (`0,18 s`); `Wave Carve` sustentado (`50 pts` / `0,55 s`) | `swipe_left` = **Alley-Oop** (`85 pts`, `0,34 s`) · `swipe_right` = **Air Reverse** (`85 pts`, `0,34 s`) |
| Swipe Cima | **Wave Aerial** perto da crista/rampa (`95 pts`, `+2,0 m/s`) ou **Lip Hop** (`50 pts`) | **360° Aerial** (`95 pts`, `0,38 s`) |
| Swipe Baixo | **Duck Dive** (`0,70 s`) sob boias (`+55 pts` + `+1,4 m/s`) | **Water Shuvit** (`75 pts`, `0,30 s`) ou fast-fall (`-12,5 m/s`) |
| Tap / Double Tap | **Cutback** (`65 pts`, spray lateral + `+1,8 m/s`); sai do tubo limpo se dentro | **Tail Grab** (`80 pts`, `0,30 s`) |
| Hold (`hold_start` → `hold_end`) | Dentro de `wave_tube`: **Tube Ride / Pump** (`85 pts` + `40 pts / 0,25 s`); soltar sai limpo (`Tube Exit`, `110 pts` + `Cash-In`) | `hold_start` sustenta **Tail Grab** |

## 3. Mecânica de Transição
- **Entrada (`Skate → Surf` — `"SPLASH!"`):**
  - `ZoneDirector` emite `transition:prepare` ~`15 s` antes do píer para pré-aquecer `SurfScenery` (`prewarmZone('surf')`).
  - No píer, dispara o QTE cinético não-letal `"SPLASH!"` (`transition_splash`, gesto `swipe_up`, `0,75 s`, `timeScale 0,58`).
  - **Acerto:** `45 ms` hit-stop, `+320` Flow bônus, explosão de gotículas no píer (`triggerSplash()`), extensão do `ComboChain` e salto alto direto na crista (`x = 2,6, y = 1,9`).
  - **Erro/Timeout (não-letal):** `bonus = 0`, jogador entra no canal seguro (`x = 0, y = 0,45`), sem morte.
- **Saída (`Surf → Snowboard` — `"FREEZE!"`):**
  - Onda tubular congela em calha glacial na aproximação do portal (`332..360 m`), disparando o QTE `"FREEZE!"` (`hold_end`, `0,75 s`, `timeScale 0,58`) preservando velocidade e `ComboChain`.

## 4. Obstáculos e Interações Exclusivas
| Tipo | Leitura Visual | Interação / Resposta |
|---|---|---|
| `wave_face` | Parede esculpida turquesa/ciano com crista branca espumosa | Eleva o piso em direção à crista; alimenta `Wave Carve` e `Wave Aerial` |
| `wave_tube` | Costelas de tubo oco brilhantes (`rail_glow`) com aviso `10 m` antes de fechar | `Hold` dentro do tubo aciona `Tube Ride / Pump`; sair limpo banca `Cash-In`; ser pego pelo fechamento dá *stumble* não-letal na 1ª vez |
| `rock` / `surfer` | Pedra escura com espuma na base / surfista coral em carving | Hitbox *player-favorable* (`-0,14 m` X, `-0,12 m` Z); contorno externo gera *stumble* |
| `buoy` | Boia cilíndrica vermelho/amarelo com base espumosa (`arrows_down`) | Permite `Duck Dive` por baixo ou desvio lateral |
| Atalho Escondido (`surf_reef_lip_shortcut`) | Arco de moedas/orbs fora da linha principal (`s = 202..246`, `x ∈ [3,4; 5,3]`) | Kicker na crista recompensa `+260` Flow e impulso (`ATALHO!`) |
| Overdrive Raro (`boost_pickup`) | Orbe dourado/coral em `s = 256` (clímax) | `5,0 s` de invulnerabilidade + `+3,0 m/s` + pulso de FOV (`+4,5°`), com aviso `<= 1,2 s` |

## 5. Feedback Audiovisual
- **Câmera (FOV / inclinação):** FOV dinâmico `60°–72°`, *dutch angle* `±7,0°` no carving, aproximação cinematográfica dentro do `wave_tube` (`back = 4,65 m`), pulso extra em `Overdrive`.
- **VFX HQ / Trails & Personagem:** `SurfSnowRig` em modo `'surf'` (`<= 2 DC`, `< 1.400` tris) acoplado ao `AraraAthlete` (`poseSurf`), spray contínuo de gotículas (`48` instâncias), explosão do píer `"SPLASH!"` (`24` instâncias), rastro de tinta colorido e speed-lines.
- **Camada de Áudio (`126 BPM`):** `AdaptiveMusicMixer` executa crossfade quantizado ao compasso para o stem `surf` (`solar_synth`: pad senoidal + arpejo solar no contratempo sobre `drums_bass`), mantendo `ON BEAT +25%` e pulso `--beat`.
