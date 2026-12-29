# GDD — FLOWSTATE (nome provisório)

Versão 0.3 — 29/12/2026 (pivot: mundo aberto → **infinite runner mobile**, decisão do Matheus no mesmo dia). Documento vivo; decisão fora daqui não aconteceu.

## 1. Visão

Infinite runner para celular (iOS/Android) onde a corrida é uma só e o esporte muda no caminho: **parkour → skate → surf → snowboard → parkour…** em zonas/biomas que se alternam sem loading, sem menu, sem parar. Sessões de **1–3 minutos**, um polegar, hook nos **3 primeiros segundos**: o jogador já nasce correndo e a primeira transição acontece antes de 30 segundos — é ela que vende o jogo no clip, no anúncio e na loja.

Fantasia: "a corrida que vira quatro esportes". Referências: *Subway Surfers* (estrutura e live ops), *Alto's Odyssey* (flow e paleta), *Temple Run* (leitura de obstáculo), *Rider* (um toque, física), *Snowboard Party* (nicho snowboard mobile). **Visual: cartunesco estilizado estilo Hi-Fi Rush** (correção do Matheus, 29/12/2026 — cel shading, contorno, cor saturada chapada, energia rítmica; realismo fora do escopo), detalhe em [DIRECAO_ARTE.md](DIRECAO_ARTE.md). O que cada um ensina está em [MERCADO_ASO.md](MERCADO_ASO.md).

## 2. Pilares

1. **A transição é o jogo.** Trocar de esporte em movimento é o diferencial, o hook do anúncio e o clip viral. Se a transição não for legível e gostosa, somos só mais um runner.
2. **Um polegar, zero tutorial.** Swipe/tap/hold; o jogador entende jogando nos primeiros 5 segundos. Primeira sessão sem conta, sem menu longo, sem download extra.
3. **Feel antes de gráfico.** Resposta de touch imediata, 60 fps em aparelho médio, morte justa ("foi minha culpa"). Gráfico premium serve ao feel, nunca o contrário.
4. **Sessão curta, retorno fácil.** Corrida de 1–3 min, recompensa no fim, motivo claro para voltar amanhã (missão diária, streak, evento).
5. **Justo por design.** Sem pay-to-win: dinheiro compra cosmético e conveniência, nunca vitória. Anúncio é opt-in (rewarded) sempre que possível.

## 3. Core loop

**Corrida (1–3 min):** nasce correndo → desvia, salta, desliza, coleta moedas/Flow → zona muda e o esporte troca em movimento (manobra de transição pontua) → velocidade e densidade de obstáculo sobem → erro encerra (ou revive por rewarded/IAP) → tela de resultado com distância, Flow, missão progredida e botão gigante de **"de novo"**.

**Meta loop (dias/semanas):** missões diárias/semanais → moedas e Flow → cosméticos (roupa, pranchas, skates, trilhas) e desbloqueio de personagens → ranking de distância (amigos/global) → eventos sazonais e zonas temáticas (live ops) → passe leve de temporada.

Progressão nunca trava a corrida: tudo que afeta gameplay é habilidade; desbloqueio é cosmético ou variação lateral (personagem com trade-off, nunca estritamente melhor).

## 4. As quatro zonas (biomas que se alternam)

A pista é gerada por **chunks** proceduralmente montados; cada zona dura ~20–40s de corrida e a fronteira entre zonas é a transição jogável. Ordem pode variar por corrida/evento; a sequência canônica ensina o jogo:

### 4.1 Parkour — cidade vertical
Telhados, becos, andaimes, fios. Swipe lateral troca de faixa/linha, swipe cima salta/vault, swipe baixo slide/rolamento, hold = wall-run curto onde houver parede marcada. É a zona de abertura: a mais legível, ensina os gestos.

### 4.2 Skate — ladeira e orla urbana
Descida com rampas, corrimões (grind automático ao pousar certo), halfpipe lateral. Hold carrega ollie (soltar = salto maior), swipe no ar = manobra (pontua, risco de queda se pousar torto). Velocidade média maior que parkour.

### 4.3 Surf — arrebentação
Onda contínua empurrando: o jogador carva na parede da onda (swipe lateral sobe/desce a parede), tap = cutback, hold = tubo (pontos por tempo, risco crescente). Obstáculos: pedras, boias, outros surfistas. A zona mais diferente visualmente — é a estrela do clip.

### 4.4 Snowboard — montanha
Descida com powder (freia, spray), gelo (acelera, escorrega), saltos naturais e árvores/bandeiras como obstáculos. Carving por swipe/hold; manobra no ar igual ao skate (mesma gramática, outra sensação).

### 4.5 Transições (o coração)
| De → Para | Como acontece |
|---|---|
| Parkour → Skate | Ladeira começa; skate já está no chão, monta sem parar |
| Skate → Surf | Píer no fim da orla; salta do skate para a prancha na onda |
| Surf → Snowboard | Onda quebra na foz gelada / portal de zona temática (evento) — transição "impossível" assumida como assinatura visual |
| Snowboard → Parkour | Neve acaba na vila; desmonta correndo pelos telhados |

Regra: transição bem executada (no timing/janela certa) pontua Flow e mostra o nome da manobra — é o momento screenshot/clip. Transição nunca mata: no pior caso, perde velocidade.

## 5. Controles touch

| Gesto | Ação geral | Variação por zona |
|---|---|---|
| Swipe ←/→ | Trocar de linha / carvar | Surf/snow: inclinação contínua |
| Swipe ↑ | Saltar | Skate: ollie curto |
| Swipe ↓ | Slide / descer rápido | Surf: desce a parede |
| Tap | Ação contextual | Surf: cutback; ar: manobra |
| Hold | Carregar / sustentar | Ollie maior, tubo, wall-run |
| Tilt (opcional, desligado por padrão) | Direção fina | Só se teste mostrar ganho; nunca obrigatório |

Latência é contrato: input → resposta visual no mesmo frame sempre que possível; buffer de input (gesto um pouco antes do obstáculo ainda conta). Morte injusta por latência é o defeito número um a caçar em teste.

## 6. Dificuldade e justiça

Velocidade e densidade sobem por distância/tempo com teto legível; padrões de obstáculo são gerados de biblioteca curada (nunca aleatório puro que cria parede impossível). Toda morte deve ser explicável pelo jogador. Near-miss pontua e celebra — risco calculado é a graça.

## 7. Monetização (sem pay-to-win)

- **Rewarded ads (opt-in):** revive, dobra recompensa da corrida, baú grátis, tentativa extra de evento. É a espinha dorsal (no Subway Surfers, anúncios são ~80–85% da receita segundo os fundadores — ver MERCADO_ASO).
- **Interstitial com parcimônia:** só entre corridas, com frequência limitada e nunca na primeira sessão. A/B testa o custo em retenção.
- **IAP cosmético:** personagens, roupas, pranchas/skates, trilhas, pacotes de moeda (moeda compra cosmético/conveniência).
- **Battle pass leve:** trilha grátis generosa + premium cosmético/missões; temporada de 4–6 semanas casada com evento/zona temática.
- **Remove ads** como IAP único — respeito a quem paga.

Nada que compre distância, velocidade ou invencibilidade permanente. Revive é conveniência limitada por corrida.

## 8. Live ops e retenção

- **Diário:** missão do dia, streak com recompensa crescente, baú por tempo.
- **Semanal:** evento com zona temática/modificador (noite, chuva, onda gigante, neve fofa), ranking do evento.
- **Temporada (4–6 sem):** passe leve + cosméticos + zona/variação nova — o motor de retorno e de ASO (update = motivo para a loja destacar).
- **Testes A/B permanentes:** primeira sessão, frequência de interstitial, preço de passe, dificuldade inicial. Decisão por métrica com amostra mínima declarada, nunca por achismo.

## 9. Metas "banger" traduzidas em número

Benchmarks e fontes em [MERCADO_ASO.md](MERCADO_ASO.md). Metas de soft launch para escalar:

| Métrica | Meta mínima p/ escalar | Excelente |
|---|---|---|
| Retenção D1 | ≥ 35% | ≥ 40% |
| Retenção D7 | ≥ 10% | ≥ 15% |
| CPI (Android, mercados-teste) | ≤ US$ 0,50 | ≤ US$ 0,30 |
| Sessões/dia por jogador ativo | ≥ 3 | ≥ 5 |
| Crash-free | ≥ 99,5% | ≥ 99,9% |
| Tamanho inicial do app | ≤ 150 MB | ≤ 100 MB |

Abaixo da meta mínima após iterações declaradas no ROADMAP: pivotar ou matar — não queimar orçamento de aquisição em jogo que não retém.

## 10. Gates go/no-go

Cada marco do [ROADMAP](ROADMAP.md) termina em gate: humano (feel, com gente de fora) nos marcos iniciais; **por métrica** do M3 em diante. Riscos nomeados: quatro zonas medíocres (mitigação: ordem sequencial, zona só nasce se a anterior passar); WebView não segurar 60 fps/feel (mitigação: critério de troca de rota no M0); runner é gênero saturado (mitigação: transição como hook + clip de 15s + ASO desde o M2).
