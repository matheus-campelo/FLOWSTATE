# Spec de Modalidade — Skate

> **M1 — Ladeira & Orla Urbana** · Zona 2 do ciclo FLOWSTATE integrada ao motor contínuo unificado (`ZoneDirector` + `SkateRace` + `SkateCourse` + `SkateRig` + `SkateScenery` + `AdaptiveMusicMixer` 126 BPM).

## 1. Identidade e Sensação (Game Feel)
- **Referência de sensação:** cadenciado, arco amplo, grind e risco × recompensa — inspirado nos runners/skates de iPhone (*True Skate* / *Touchgrind Skate* / estilo *THPS* adaptado para 1 mão em retrato) com estética cartoon vibrante de *Hi-Fi Rush*.
- **Bioma associado:** **Ladeira & Orla Urbana ao Pôr do Sol (`SKATE_PALETTE`)** — céu em bandas rosa/magenta/laranja/amarelo-sol (`0x461959 → 0xffc63d`), disco solar baixo, encosta costeira, faixa oceânica turquesa, calçadão dourado, palmeiras em silhueta roxa escura e sombras roxas (`0x5c2a7e` / `0x3b1957` — nunca preto puro).
- **Velocidade base / máxima:** `17 m/s` (base) → `27 m/s` (máxima), preservando velocidade e `ComboChain` aberta na entrada da transição `Parkour → Skate`.

### Parâmetros Físicos Implementados (`SKATE_PROFILE`)
| Parâmetro | Valor | Função no Feel / Contrato |
|---|---|---|
| Controle lateral (`steeringModel`) | `continuous_carve` | Carving contínuo fluido em 1 mão |
| Resposta lateral (`lateralResponseSec`) | `0,14 s` | Carving ágil com leve inércia de truck/roda |
| Largura de pista (`SKATE_EDGE`) | `11,2 m` (`[-5,6; +5,6]`) | Calçadão largo com divisões de risco × recompensa |
| Velocidade base / máxima | `17 m/s` / `27 m/s` | Ritmo superior ao Parkour |
| Impulso vertical (`jumpVelocityMps`) | `14,2 m/s` | Base do `Ollie`; `Big Air` com `hold` e rampa até `+28%` (`×1,12` em rampa) |
| Gravidade (`gravityMps2`) | `32 m/s²` | Tempo no ar legível para encadear flicks |
| Fast-fall (`fastFallGravityMultiplier`) | `2,6×` | Queda rápida ou `Manual` ao deslizar perto do pouso |
| Coyote time / Input buffer | `0,10 s` / `0,17 s` | Perdão de borda e buffer de ações |
| Dutch angle máximo (`dutchAngleMaxDeg`) | `±2,5°` | Inclinação de câmera nas curvas de carving |
| Pouso torto (`CROOKED_LANDING_THRESHOLD_SEC`) | `> 0,08 s` | Manobra inacabada no pouso gera `Bail` (quebra apenas `pendingFlow`) |
| Invulnerabilidade pós-transição | `1,2 s` | Proteção imediata + `5–8 s` de ambientação segura (`0..95 m`) |

### Métricas Derivadas de Solvabilidade
- **Tempo de voo base:** $t_{\text{air}} = \frac{2 \cdot 14{,}2}{32} = 0{,}8875\text{ s}$
- **Altura máxima base:** $H_{\max} = \frac{14{,}2^2}{2 \cdot 32} = 3{,}151\text{ m}$
- **Fenda máxima segura ($G_{\max}$):** `9,96 m` (`17 m/s`), `13,16 m` (`22 m/s`), `16,35 m` (`27 m/s`) — o vão elevado do Píer do Pôr-do-Sol (`[294; 299,5]`, `5,5 m`) fica bem abaixo de `G_max`.
- **Espaçamento mínimo seguro ($S_{\min}$):** `6,63 m` (`17 m/s`), `8,36 m` (`22 m/s`), `9,72 m` (`27 m/s`).

## 2. Mapeamento de Controles
| Gesto Mobile (1 mão em retrato) | Ação no Solo / Rampa | Ação no Ar |
|---|---|---|
| Swipe / Arraste Esquerda–Direita | Carving contínuo (`0,14 s`); encaixe em `grind_rail` e `halfpipe_wall` | `swipe_left` = **Kickflip** (`75 pts`, `0,34 s`) · `swipe_right` = **Heelflip** (`75 pts`, `0,34 s`) |
| Swipe Cima | **Ollie** imediato (`14,2 m/s`); em rampa bonifica amplitude | **360 Spin** (`95 pts`, `0,40 s`) |
| Swipe Baixo | **Crouch** (`0,75 s`) sob pórticos (`pipe`) | **Pop Shuvit** (`80 pts`, `0,32 s`) ou **Manual / Nose-Manual** (`1,25 s`) se próximo do solo (`≤ 0,55 m` descendo); fast-fall se no alto |
| Hold (`hold_start` → `hold_end`) | Carrega **Ollie / Big Air** (`0..0,45 s`) e lança ao soltar | `hold_start` = **Indy Grab** (`85 pts`, `0,32 s`, sustenta pose enquanto segura) |
| Tap | **Revert** (`0,65 s` de janela para ligar cadeia no solo) | **Melon Grab** (`70 pts`, `0,28 s`); ou **Revert** próximo ao pouso |

### Sistema de Combos, Elos e Cash-In (`skate-tricks.ts` + `ComboChain`)
- **Elos de continuidade:** `Grind` magnético em corrimão, `Manual` / `Nose-Manual`, `Revert` e `Halfpipe Carve` mantêm a cadeia aberta atravessando trechos planos e rampas.
- **Cash-In:** pousar com as rodas alinhadas (`trickTimeRemainingSec ≤ 0,08 s`) e encerrar elos bancará `pendingFlow × multiplier` (`1×–8×`, `D → S+`) no `flowScore`, com *hit-stop* de `45 ms` nos cash-ins altos.
- **Bail:** pousar torto (`> 0,08 s` restantes de flip/spin) ou escapar lateralmente do corrimão aciona `Bail` (*soft stumble* não-letal que zera apenas `pendingFlow`, preservando o `flowScore` já bancado).

## 3. Mecânica de Transição
- **Entrada (`Parkour → Skate` — `"CRASH!"`):**
  - `ZoneDirector` emite `transition:prepare` ~`15 s` antes do portal para pré-aquecer `SkateScenery` (`prewarmSkate`) sem travamentos.
  - No portal, dispara o QTE cinético não-letal `"CRASH!"` (`transition_crash`, gesto `swipe_down`, `0,75 s`, `timeScale 0,58`).
  - **Acerto:** `45 ms` hit-stop, `+320` Flow bônus, estilhaçamento do outdoor `"CRASH!"` (`triggerCrashBillboard()`), extensão do `ComboChain` aberto e lançamento direto para o corrimão elevado de entrada (`x = 2,7`, `s = 4..26`).
  - **Erro/Timeout (não-letal):** `bonus = 0`, jogador rompe para a rampa descendente segura (`x = 0`, `y = 1,8`), sem morte.
  - **Sistemas que colidem:** velocidade atual (`carriedSpeedMps`), `ComboChain` (`chainCount`, `multiplier`, `pendingFlow`, `flowScore`), moedas e tempo contínuo atravessam intactos para o Skate com `1,2 s` de invulnerabilidade + `6 s` de ambientação segura (`0..95 m`).
- **Saída (`Skate → Parkour` no M1 / `Skate → Surf` no M2):**
  - No M1, `ZoneDirector` cicla `Parkour ↔ Skate` de forma contínua e limpa (`resetCrashBillboard()` ao voltar para Parkour); no M2, `Skate → Surf` entra no píer com QTE `"SPLASH!"`.

## 4. Obstáculos e Interações Exclusivas
| Tipo | Leitura Visual | Interação / Resposta |
|---|---|---|
| `grind_rail` | Corrimão elevado turquesa ou amarelo-sol com brilho emissivo (`rail_glow`) | Snap magnético no pouso alinhado → **Grind** contínuo com faíscas e boost (`+2,2 m/s`) |
| `halfpipe_wall` | Parede curva magenta com coping turquesa nas bordas (`±4,1..5,6 m`, `chevron_side`) | **Halfpipe Carve** lateral elevado; salto no topo lança `Big Air` |
| `ramp` (kicker) | Rampa laranja/magenta listrada (`arrows_up`) | Elevação contínua de piso; `Ollie`/soltura manual no topo concede impulso extra |
| `hurdle` / `pipe` | Barreira de pista e pórtico aéreo (`arrows_up` / `arrows_down`) | Hitbox *player-favorable* (`-0,14 m` X, `-0,12 m` Z); `Ollie` sobre barreira / `Crouch` ou `Manual` sob pórtico |
| Linhas Risco × Recompensa | Split `112..172 m` e `286..340 m` com abismo central visível | Linha baixa segura contínua vs linha elevada de corrimão/vão com concentração de `flow_orb` na borda |

## 5. Feedback Audiovisual
- **Câmera (FOV / inclinação):** FOV dinâmico `60°–72°`, tracking suave em `SKATE_SLOPE = 0,04`, zoom em QTE, *dutch angle* `±2,5°` no carving (`0°` com `prefers-reduced-motion`).
- **VFX HQ / Trails & Personagem:** `SkateRig` anexado ao `AraraAthlete` (`800–1500` tris, `2 DC`, contorno inverted hull + rodas emissivas turquesa/laranja), pose de stance lateral e animações dedicadas para todas as manobras, rastro de tinta colorido, speed-lines e estilhaços físicos (`SHARD_CAP = 16`) no outdoor `"CRASH!"`.
- **Camada de Áudio (`126 BPM`):** `AdaptiveMusicMixer` executa crossfade quantizado ao compasso para o stem `skate` (riff punk-bass sobre `drums_bass`) com `ComboIntensity` (`0..1`), pulso visual no badge de Rank (`--beat`) e bônus `ON BEAT +25%` na janela `±12%` da batida.
