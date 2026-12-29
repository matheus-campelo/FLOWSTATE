# Especificação das 4 Modalidades

> **M0 em avaliação** · O [parkour dos telhados](modalities/parkour.md) abre com direção lateral contínua, duelo opcional e saltos entre níveis. O plano de quatro modalidades continua sujeito aos testes de cada marco.

> Expandir cada uma com [TEMPLATE-modality.md](../templates/TEMPLATE-modality.md) quando o marco dela chegar. Zona só nasce se a anterior passar no gate (3 zonas excelentes > 4 medíocres).

## 1. Parkour — cidade vertical (zona de abertura)
Telhados, becos, andaimes, fios. Swipe lateral troca de faixa/linha, swipe cima salta/vault, swipe baixo slide/rolamento, hold = wall-run curto em parede marcada. Sensação: seco, responsivo, vertical. É a mais legível — ensina os gestos. **Marco: M0.**

## 2. Skate — ladeira e orla urbana
Descida com rampas, corrimões (grind automático ao pousar certo), halfpipe lateral. Hold carrega ollie (soltar = salto maior), swipe no ar = manobra (pontua; pousar torto arrisca queda). Velocidade média maior que parkour. Sensação: cadenciado, arco e grind. **Marco: M1** (com a primeira transição).

## 3. Surf — arrebentação
Onda contínua empurrando: carva na parede da onda (swipe lateral sobe/desce), tap = cutback, hold = tubo (pontos por tempo, risco crescente). Obstáculos: pedras, boias, outros surfistas. Sensação: fluido, arcos largos. Zona mais diferente visualmente — estrela do clip. **Marco: M2.**

## 4. Snowboard — montanha
Descida com powder (freia, spray), gelo (acelera, escorrega), saltos naturais, árvores/bandeiras. Carving por swipe/hold; manobra no ar na mesma gramática do skate, outra sensação. Sensação: alta velocidade, carving agressivo. **Marco: M2.**

## 5. Transições (o coração do jogo)
| De → Para | Como acontece |
|---|---|
| Parkour → Skate | Ladeira começa; skate já está no chão, monta sem parar |
| Skate → Surf | Píer no fim da orla; salta do skate para a prancha na onda |
| Surf → Snowboard | Onda quebra na foz gelada — transição "impossível" assumida como assinatura visual |
| Snowboard → Parkour | Neve acaba na vila; desmonta correndo pelos telhados |

Regras: transição bem executada (janela de timing certa) pontua Flow, mostra o nome da manobra e é o momento screenshot/clip. **Transição nunca mata** — no pior caso, perde velocidade. A troca de paleta da zona é o aviso visual (ver [art-bible.md](../02-art-and-audio/art-bible.md)).

## Tabela unificada de gestos e transições — relatório Gemini 29/12/2026

| Gesto | Parkour | Skate | Surf | Snowboard |
|---|---|---|---|---|
| Swipe esq/dir | Troca de faixa seca (0,12s); wall-run automático em fachada | Carve rápido (0,14s); encaixe magnético em grind | Carving hidrodinâmico com inércia (0,18s) na parede da onda | Edge carve agressivo (0,16s), spray de neve |
| Swipe cima | Salto curto + vault automático | Ollie elástico; em rampa vira big air | Cutback/aerial com gravidade reduzida | Salto alpino de máxima amplitude |
| Swipe baixo | Slide/rolamento; no ar, fast-fall | Manual/crouch (mantém combo); no ar, slam no corrimão | Duck dive / agachar no tubo (multiplicador de risco) | Tuck aerodinâmico; no ar, stomp |
| Hold / toque extra | Hold em parede estende wall-run; double-tap overdrive/escudo | Hold no ar = kickflip/grab | Hold na face da onda = pump (acumula velocidade) | Hold no ar = backflip/360°; pouso limpo = boost |
| Transição de saída (~5s, com onomatopeia) | Outdoor rompível **"CRASH!"** → rampa de concreto → Skate | Píer, skate morfa em prancha **"SPLASH!"** → Surf | Tubo congela ao redor **"FREEZE!"** → Snowboard | Viaduto/teleférico **"DROP!"** → telhados → Parkour |

Assistência pós-transição: ~1,2s de invulnerabilidade/assistência + 5–8s de ambientação segura; telemetria de mortes pós-transição (corrigir se >15%).

## Física determinística e solvabilidade (relatório Gemini 29/12/2026)

Fendas e espaçamentos derivam do perfil físico ativo, nunca de parâmetro fixo: tempo de voo `t_air = 2·v_y/g`, altura `H_max = v_y²/(2g)`, fenda máxima segura `G_max(v) = max(2,0; 0,72·v·t_air − L_p)` (margem de 72%), espaçamento mínimo `S_min(v) = v·(t_react + t_lane)` com `t_react` 0,25s base / 0,22s pico. Chunk declara máscara de faixas entrada/saída; gerador só encadeia interseção não-nula e valida `G_max`/`S_min` na velocidade projetada. CI: simulador autônomo a 60 Hz percorre 10.000 combinações de chunks por esporte (velocidades mín/média/máx) e reprova o build se alguma sequência fechar todas as rotas.
