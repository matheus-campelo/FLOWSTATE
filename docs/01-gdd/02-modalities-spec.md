# Especificação das 4 Modalidades

> **M0 + M1 + M2 integrados (31/12/2026)** · Todas as 4 zonas ([Parkour](modalities/parkour.md) → [Skate](modalities/skate.md) → [Surf](modalities/surf.md) → [Snowboard](modalities/snowboard.md) → Parkour) operam em ciclo contínuo via `ZoneDirector` com QTEs não-letais (`"CRASH!"`, `"SPLASH!"`, `"FREEZE!"`, `"DROP!"`) sobre o motor unificado (`AraraScene` + `AraraAthlete` + `AdaptiveMusicMixer` 126 BPM).

> As specs detalhadas estão em `docs/01-gdd/modalities/`. A abertura de cada zona depende do gate anterior. O experimento isolado M0b de parkour → skate requer autorização do Matheus e mantém os critérios do [roadmap](../../ROADMAP.md).

## 1. Parkour — cidade vertical (zona de abertura)
Telhados, becos, andaimes, toldos elásticos, corrimões e fios. Direção contínua/faixas no eixo X, swipe cima salta / *speed vault* com timing, swipe baixo *slide / landing roll*, hold = *wall-run* com saída em *wall-kick* diagonal. Introduz a **cadeia inicial de combos de parkour** (*speed vault → wall-run → wall-kick → manobra aérea → roll/dive-to-slide boost*, empilhando multiplicador com *cash-in* no pouso limpo) e os **primeiros QTEs cinéticos não-letais** em setpieces de ápice (passagem sobre o trem, saída do mural, salto de abismo e atalhos). Sensação: seco, responsivo, vertical. É a mais legível — ensina a gramática gestual. **Marco: M0.**

## 2. Skate — ladeira e orla urbana ([spec detalhada](modalities/skate.md))
Descida com rampas, corrimões (*grind* magnético ao pousar certo) e halfpipe lateral. **Protagoniza o sistema completo de combos de manobras na pegada skate mobile de iPhone** (*True Skate* / *Touchgrind Skate* / estilo *THPS* adaptado para 1 mão em retrato): *hold* carrega *ollie* / *big air* em rampa; flicks/swipes direcionais no ar disparam manobras distintas (*kickflip, heelflip, shuvit, grab, spin*); **elos de continuidade** (*grind*, *manual / nose-manual* e *revert*) mantêm a cadeia aberta empilhando nomes e multiplicador (`×1 → ×2 → ×3...`). Pousar limpo banca (*cash-in*) em Flow/velocidade/Style Rank; pouso torto ou raspagem (*bail/stumble*) quebra o combo não bancado. Velocidade média maior que parkour (`17–27 m/s`, carving `0,14 s`). Sensação: cadenciado, arco, grind e risco × recompensa. **Marco: M1 — entregue e integrado (`Parkour → Skate` com QTE `"CRASH!"`).**

## 3. Surf — arrebentação
Onda contínua empurrando: carva na parede da onda (direção contínua sobe/desce), tap = *cutback*, hold = tubo/pump (pontos por tempo, risco crescente). Estende a **cadeia de combos com elos e *cash-in*** (*cutback → aerial → tubo*, conectando manobras via carve/pump na face da onda e bancando na saída limpa). Obstáculos: pedras, boias, outros surfistas. Sensação: fluido, arcos largos. Zona mais diferente visualmente — estrela do clip. **Marco: M2.**

## 4. Snowboard — montanha
Descida com powder (freia, spray), gelo (acelera, escorrega), saltos naturais, árvores/bandeiras. Carving contínuo agressivo; estende os **combos encadeados + *cash-in*** na mesma gramática do skate (*grab → backflip/360° → edge carve*, usando *edge carve* e pouso limpo para manter e bancar o combo; pouso torto quebra o combo não bancado). Sensação: alta velocidade, amplitude e carving agressivo. **Marco: M2.**

## 5. Transições e QTEs Cinéticos (o coração do jogo)
| De → Para | Como acontece (com QTE cinético não-letal) |
|---|---|
| Parkour → Skate | Outdoor rompível **"CRASH!"** + QTE em retrato → rampa de concreto → skate monta sem parar |
| Skate → Surf | Píer no fim da orla + QTE **"SPLASH!"** → salta do skate morfando para a prancha na onda |
| Surf → Snowboard | Tubo congela na foz gelada + QTE **"FREEZE!"** — transição "impossível" como assinatura visual |
| Snowboard → Parkour | Viaduto/teleférico + QTE **"DROP!"** → desmonta correndo pelos telhados |

Regras: cada transição (além de setpieces de ápice e atalhos/ultrapassagens) dispara um **QTE cinético curto e diegético em retrato** (swipe direcional, tap rítmico no timing ou hold-release) com câmera dinâmica, *hit-stop* curto (`40–50 ms`) e *slow-mo* leve opcional de leitura. **QTE e transição nunca matam por erro** — falhar entrega a linha padrão/lenta; acertar no timing dispara explosão de Flow/velocidade, anima manobra assinatura, estende o combo aberto e entrega o momento screenshot/clip. A troca de paleta da zona é o aviso visual (ver [art-bible.md](../02-art-and-audio/art-bible.md)). **Continuidade jogável:** a passagem deve preservar estado de combo/Flow/momentum, com ao menos duas linhas/qualidades de entrada gerando distintas possibilidades no próximo esporte. Um erro de timing mantém uma linha de recuperação; a passagem não é uma cutscene ou troca cosmética.

## Tabela unificada de gestos, combos e transições (calibrada 29/12/2026)

| Gesto | Parkour | Skate | Surf | Snowboard |
|---|---|---|---|---|
| Swipe esq/dir | Direção lateral; no ar: ajuste / *aerial flip* | Carve rápido (`0,14 s`); encaixe em *grind*; no ar: flicks (*kickflip, heelflip, shuvit, spin*) | Carving hidrodinâmico com inércia (`0,18 s`) na parede da onda | *Edge carve* agressivo (`0,16 s`), spray de neve; no ar: flick de giro |
| Swipe cima | Salto + *speed vault* com timing / *wall-kick* | *Ollie* elástico; em rampa vira *big air* | *Cutback / aerial* com gravidade reduzida | Salto alpino de máxima amplitude |
| Swipe baixo | *Slide / landing roll* (elo + *boost*); no ar: *fast-fall* | *Manual / nose-manual* (elo de combo); no ar: *slam* no corrimão | *Duck dive* / agachar no tubo (multiplicador de risco) | *Tuck* aerodinâmico; no ar: *stomp* |
| Hold / toque extra | *Hold* em parede estende *wall-run*; *tap* rítmico em QTE | *Hold* carrega *ollie* / *grab* no ar; *revert* na aterrissagem conecta combo | *Hold* na face da onda = *pump* (elo + velocidade); *tap* = *cutback* | *Hold* no ar = *grab / backflip / 360°*; pouso limpo = *cash-in* + *boost* |
| Cadeia de combo & elos | *Speed vault → wall-run → wall-kick → aerial → roll boost* | *Flip/shuvit/grab* ↔ *grind / manual / revert* (*cash-in* no pouso limpo; *bail* quebra) | *Cutback → aerial → tubo* (elo: carve/pump) | *Grab → backflip/360° → edge carve* (elo: *edge carve* / pouso limpo) |
| QTE de transição (~5 s, não-letal) | Outdoor rompível **"CRASH!"** → rampa → Skate (M0 também tem QTEs em trem/mural/abismo) | Píer, skate morfa em prancha **"SPLASH!"** → Surf | Tubo congela ao redor **"FREEZE!"** → Snowboard | Viaduto/teleférico **"DROP!"** → telhados → Parkour |

Assistência pós-transição: ~1,2s de invulnerabilidade/assistência + 5–8s de ambientação segura; telemetria de mortes pós-transição (corrigir se >15%).

## Física determinística e solvabilidade (relatório Gemini 29/12/2026)

Fendas e espaçamentos derivam do perfil físico ativo, nunca de parâmetro fixo: tempo de voo `t_air = 2·v_y/g`, altura `H_max = v_y²/(2g)`, fenda máxima segura `G_max(v) = max(2,0; 0,72·v·t_air − L_p)` (margem de 72%), espaçamento mínimo `S_min(v) = v·(t_react + t_lane)` com `t_react` 0,25s base / 0,22s pico. Chunk declara máscara de faixas entrada/saída; gerador só encadeia interseção não-nula e valida `G_max`/`S_min` na velocidade projetada. CI: simulador autônomo a 60 Hz percorre 10.000 combinações de chunks por esporte (velocidades mín/média/máx) e reprova o build se alguma sequência fechar todas as rotas.
