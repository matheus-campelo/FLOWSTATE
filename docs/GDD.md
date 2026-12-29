# GDD — FLOWSTATE (nome provisório)

Versão 0.1 — 29/12/2026. Documento vivo; decisão fora daqui não aconteceu.

## 1. Visão

Um mundo aberto dinâmico e contínuo onde o jogador transita entre **parkour, skate, surf e snowboard** sem loading, sem menu de troca de modo e sem quebrar o fluxo. A fantasia não é "quatro minijogos": é **uma descida infinita** — a montanha vira rio, o rio vira cidade, a cidade vira praia, a praia vira onda. O terreno manda no esporte; o jogador só mantém o flow.

Referências de fantasia: *Riders Republic* (mundo multi-esporte), *Steep* (montanha), *Mirror's Edge* (parkour legível), *Descenders* (flow e velocidade), *Session* (skate com peso). Referência de produção: BROOMMATES — gates humanos cedo, nota honesta, escopo que cabe.

## 2. Pilares

1. **O fluxo nunca para.** Toda transição de modo acontece em movimento. Se o jogador precisa parar, abrir menu ou esperar loading, o design falhou.
2. **O terreno é o nível.** Não há pistas fechadas: a cidade é desenhada para parkour+skate, a costa para surf, a montanha para snowboard — e as fronteiras entre zonas são jogáveis, não paredes.
3. **Movimento com peso, leitura instantânea.** Física crível o bastante para sentir velocidade e inércia; simples o bastante para o jogador saber em 5 segundos o que fazer. Realismo visual nunca pode custar legibilidade (lição: saturação e leitura primeiro).
4. **Mundo dinâmico de verdade.** Clima, maré, vento e ciclo dia/noite mudam as condições de jogo (onda maior com vento, neve fofa vs. gelo, rua molhada escorrega), não só o visual.
5. **Diversão provada em caixa cinza.** Nenhum modo ganha arte final antes de passar no gate de diversão com gente de fora.

## 3. Core loop

**Sessão típica (10–25 min):** spawn no topo (montanha ou telhado) → descida encadeando modos conforme o terreno → manobras e linhas geram **Flow** (moeda de estilo) → Flow desbloqueia rotas, equipamentos e condições (ex.: vento offshore para ondas melhores) → desafios opcionais no caminho (tempo, linha, foto, coleta) → retorno ao topo por teleférico/elevador/vento, já planejando a próxima descida.

Loop de longo prazo: dominar linhas, desbloquear zonas e equipamentos, desafios semanais com condições dinâmicas, e (futuro) descer junto com amigos.

Não há "game over": queda custa Flow e velocidade, nunca progresso. Falha é engraçada e recuperável (pilar herdado do BROOMMATES).

## 4. Os quatro modos e as transições

### 4.1 Parkour (cidade vertical)
Correr, saltar, escalar, wall-run curto, vault, slide, rolamento. Cidade densa de prédios baixos/médios com telhados conectados, becos, escadas, andaimes, fios e rampas naturais. É o modo "a pé" e o conector universal: qualquer modo pode virar parkour ao desmontar.

### 4.2 Skate (cidade + ladeiras)
Empurrar, ollie, grind, slide, manual, downhill. Compartilha a cidade com o parkour: a mesma ladeira que você desce correndo vira linha de skate. Física com peso (Session como referência de sensação, sem simulação de dois analógicos no MVP).

### 4.3 Surf (costa e foz)
Remar, dropar, cavar a parede da onda, tubo, aéreo, cutback. Ondas geradas proceduralmente com conjuntos (sets), vento e maré do sistema dinâmico. A foz do rio cria onda de rio ocasional — ponte jogável entre cidade e mar.

### 4.4 Snowboard (montanha)
Carving, powder, saltos naturais, halfpipe natural, avalanche cosmética (nunca punitiva). Neve com profundidade variável: powder freia e espirra, gelo acelera e escorrega.

### 4.5 Transições (o coração do jogo)
| De → Para | Como acontece em movimento |
|---|---|
| Snowboard → Parkour/Skate | A neve acaba na vila de montanha; desmonta correndo ou já cai no skate na rua |
| Parkour → Skate | Joga o skate no chão e monta sem parar (botão contextual) |
| Skate → Surf | Ladeira termina no píer; salta do skate direto para a prancha na água |
| Parkour → Surf | Mergulho do píer/pedra na onda que está passando |
| Surf → Parkour | Onda morre na areia; sai correndo para a orla |
| Qualquer → Topo | Teleférico, elevador de prédio, vento ascendente (parapente futuro) — viagem jogável, não loading |

Regra: **transição é manobra**, pontua Flow quando bem executada. O tutorial ensina transições, não modos isolados.

## 5. Mundo dinâmico aberto

Três zonas conectadas num vale único e contínuo (sem instância separada):

1. **Montanha (norte, alta):** neve, pinheiros, vila alpina na base, teleférico. Snowboard + parkour na vila.
2. **Cidade (centro, ladeira até o mar):** vertical, densa, telhados, becos, skateparks naturais, rio cortando até a foz. Parkour + skate.
3. **Costa (sul):** praia, píer, pedras, mar aberto com sets de ondas, ilha próxima. Surf + parkour costeiro.

**Dinâmico de verdade:** ciclo dia/noite, clima (sol, nublado, chuva, neve, vento), maré e swell que mudam tamanho/direção das ondas, neve que acumula/derrete por altitude e hora. Condições são comunicadas diegeticamente (bandeiras, céu, som do mar) e por um "boletim" opcional.

Escala alvo do MVP de mundo (M4): vale de ~2×2 km jogáveis. Menor e denso vence maior e vazio — densidade de linha por metro é a métrica, não quilômetros quadrados.

## 6. Progressão

- **Flow** (estilo): ganho por manobras, linhas limpas e transições; gasto em equipamentos e desbloqueio de rotas/condições.
- **Equipamentos:** pranchas/skates/tênis com trade-offs reais (velocidade × controle × manobra), nunca só +número.
- **Zonas e rotas:** atalhos e linhas secretas descobertas explorando; mapa se revela descendo, não comprando.
- **Desafios:** linhas cronometradas, fotos, coletáveis de risco, desafios semanais com clima fixo.
- **Cosméticos:** roupa e equipamento — o personagem é visto em terceira pessoa, cosmético tem valor (lição do BROOMMATES).

## 7. Multiplayer (futuro, fora do MVP)

Cooperativo/competitivo leve: descer junto, fantasmas de linhas, desafios assíncronos. Só entra depois do M4 e de prova de que o single-player diverte sozinho. Nada de netcode antes do gate de diversão solo.

## 8. Monetização (hipótese, não decisão)

Web primeiro (grátis para jogar, alcance máximo). Se provar tração: cosméticos e passe de temporada; nunca pay-to-win de equipamento. Steam como segundo passo se o desempenho web limitar a ambição. Nenhuma decisão de monetização antes do M2.

## 9. Gates go/no-go

Cada marco do [ROADMAP](ROADMAP.md) termina em **gate humano de diversão**: pessoas de fora do projeto jogam sem tutorial longo; critérios objetivos escritos antes (ex.: "3 de 5 jogadores encadeiam uma transição sem instrução e pedem para descer de novo"). Gate reprovado = pivotar o modo ou matar o marco — não "adicionar conteúdo até ficar bom".

Riscos de design nomeados desde já: quatro modos medíocres em vez de um excelente (mitigação: ordem M0→M3, cada modo só nasce se o anterior passar); mundo grande e vazio (mitigação: vale pequeno e denso); realismo comendo legibilidade (mitigação: pilar 3 e testes de leitura em thumbnail/velocidade).
