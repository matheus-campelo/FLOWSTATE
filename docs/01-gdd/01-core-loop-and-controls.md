# Core Loop, Meta Loop e Controles

> **Teste jogável do M0** · [Voo da Arara](../04-production/m0-voo-da-arara.md) usa arraste contínuo com gesto vertical no mesmo toque. O arco decide o duelo aos 360 m e a corrida prossegue. As trocas discretas abaixo continuam em `?classic=1`.

O [contrato ativo de parkour](modalities/parkour.md) combina arraste relativo e gesto vertical. A referência vertical acompanha reversões. O limiar usa 8,3% da largura, com mínimo de 23 px e máximo de 48 px. A zona morta é 16% desse limiar. Rearme por inversão intencional ou repouso de 105 ms. A soltura processa a última posição. O primeiro dedo mantém a captura. Cancelamento e perda de foco limpam intenções pendentes. O toque interrompido não aciona o menu que surgir sob o dedo. A retomada é explícita.

A ação geral pode ser antecipada em 170 ms e o salto ainda cabe até 100 ms depois da borda. O contexto da parede consome a intenção uma vez e bloqueia o mergulho em erro. No voo, ↓ prepara o rolamento durante a descida. A pontuação em amarelo só passa ao saldo ao concluir uma saída válida.

## 1. Core Loop (dentro da corrida, 2–4 min)
Nasce correndo → interage com o cenário encadeando manobras e elos em cadeia aberta (*cash-in* no pouso limpo para multiplicar Flow e velocidade) → atravessa setpieces e trocas de zona com **QTEs cinéticos não-letais** (acertar o timing explode Flow e estende o combo; errar segue a linha padrão sem matar) → velocidade e densidade sobem → erro real encerra (ou revive por rewarded/IAP limitado) → resultado com distância, Flow, maior combo bancado, missão progredida e botão gigante de **"de novo"**. Near-miss e *cash-in* sob risco pontuam e celebram — risco calculado é a graça.

## 2. Meta Loop (dias/semanas)
Missões diárias/semanais → moedas e Flow → cosméticos (roupa, pranchas, skates, trilhas) e personagens → ranking de distância (amigos/global) → eventos sazonais/zonas temáticas → passe leve de temporada. Progressão nunca trava a corrida: desbloqueio é cosmético ou variação lateral (trade-off, nunca estritamente melhor).

## 3. Controles touch (gramática única, sensação por zona)
| Gesto | Ação geral | Variação por zona |
|---|---|---|
| Swipe ←/→ | Trocar de linha / carvar | Surf/snow: inclinação contínua; no ar: flick de manobra (*kickflip, heelflip, shuvit, spin*) |
| Swipe ↑ | Saltar / *speed vault* | Skate: *ollie* curto; no ar: *aerial / flip* |
| Swipe ↓ | Slide / *roll* / descer rápido | Skate: *manual / nose-manual* (elo de combo) ou slam; surf: desce a parede/tubo |
| Tap | Ação contextual / QTE rítmico | Surf: *cutback*; no ar: manobra/ajuste; QTE: confirmação rítmica no timing |
| Hold (e hold-release) | Carregar / sustentar / QTE | *Ollie* maior, *grab*, tubo, *wall-run*, *revert* / segurar-soltar em QTE cinético |
| Tilt (opcional, desligado) | Direção fina | Só se teste mostrar ganho; nunca obrigatório |

## 4. Ergonomia e justiça (contrato)
- **Latência:** input → resposta visual no mesmo frame sempre que possível; morte injusta por latência é o defeito nº 1 a caçar.
- **Input buffering:** gesto 100–150 ms (160–180 ms no touch) antes do ponto ideal ainda conta.
- **Coyote time:** 80–120 ms (alvo 100 ms) ao sair de bordas/rampas.
- Dificuldade sobe por distância/tempo com teto legível; padrões de biblioteca curada e validada como vencível (nunca aleatório puro que cria parede impossível). Toda morte explicável pelo jogador.

## 5. Combos de Manobras e QTEs Cinéticos (Direção Calibrada — 29/12/2026)
- **Combos de manobras (pegada jogos famosos de skate de iPhone — *True Skate* / *Touchgrind Skate* / estilo *THPS* adaptado para 1 mão em retrato):**
  - **Vocabulário gestual responsivo:** flicks/swipes direcionais no ar executam manobras distintas (*kickflip, heelflip, shuvit, grab, spin / aerial parkour flips*), sempre legíveis no terço inferior do polegar.
  - **Elos de continuidade:** manobras se conectam sem fechar a cadeia através de *manual / nose-manual*, *grind* em corrimão, *revert*, *wall-run* e *landing roll / slide-boost* (além de *carve/pump* no Surf e *edge carve* no Snowboard).
  - **Cadeia aberta + *Cash-in* (Risco × Recompensa):** enquanto o jogador conecta manobras + elos sem cair ou errar o pouso, o combo permanece aberto empilhando nomes e multiplicador (`×1 → ×2 → ×3...`). Pousar limpo/fechar a sequência **"banca" (*cash-in*)** o combo em Flow, velocidade e Style Rank; pouso torto ou raspagem (*bail/stumble*) quebra apenas o combo não bancado (integrado ao *soft stumble*, preservando morte justa).
- **QTEs (Quick Time Events) cinéticos e cinematográficos:**
  - **Quando disparam:** em setpieces e ápices — passagem sobre o trem, saída do mural e saltos de abismo no M0 (Voo da Arara), rupturas/transições entre esportes (`Parkour → Skate → Surf → Snowboard`) no M1–M2 e oportunidades de atalho/ultrapassagem.
  - **Leitura em retrato one-handed:** prompt curto e diegético (swipe direcional, tap rítmico no timing ou hold-release) acompanhado de enquadramento dinâmico de câmera, *hit-stop* curto (`40–50 ms`) e *slow-mo* leve opcional de leitura.
  - **Regra de ouro (nunca mata por erro):** alinhado à morte justa e às transições não-letais, errar um QTE **jamais mata o jogador** — entrega a linha padrão/lenta; acertar no timing dispara explosão de Flow/velocidade, anima uma manobra assinatura e estende o combo aberto.

## Design de corrida — relatório Gemini 29/12/2026

- **Style Rank D → C → B → A → S → S+**, multiplicando pontos de manobra de 1× a 8× (near-miss <0,35 m, vault, grind, manobra e *cash-in* de combo).
- **ON BEAT +25%:** ação perto da batida ganha selo e bônus, **sem punir** quem joga sem fone ou fora do ritmo.
- **Curva sawtooth (dente de serra)** por bioma: 5–8s de ambientação segura pós-transição → escala 15–20s → clímax risco-recompensa ~10s → portal de transição como alívio/pico. Piso e teto sobem a cada ciclo completo. Velocidade/obstáculos derivam de curva em **segundos de intervalo**, nunca metros fixos.
- **Transição a cada 35–45s** (600–900 m); corrida típica de **2–4 min** percorre os 4 esportes (ciclo completo). Primeira transição continua <30s na primeira corrida.
- **Retrato one-handed** como orientação principal (terço inferior = zona do polegar); paisagem/Bluetooth pós-soft-launch como acessibilidade.
- **Vocabulário unificado: 4 swipes + hold** nos 4 esportes; o que muda é gravidade, inércia, câmera e tradução do gesto (tabela em [02-modalities-spec.md](02-modalities-spec.md)).
- **Tolerância de input:** coyote time **100 ms**, input buffer **160–180 ms** (acima do padrão de teclado, pela imprecisão tátil), **soft stumble** (raspar <0,18 m quebra combo não bancado e solta faísca; só morre na 2ª raspagem em 3s), **hit-stop 40–50 ms** em perfect landing/transição/QTE (70–100 ms só em overdrive/quebra de escudo; ≥150 ms vira sensação de lag). Janelas em segundos (dt), nunca frames fixos.
- **Câmera:** FOV dinâmico **60° → 72°** (pico snowboard/overdrive), Dutch angle 4–8° no carving surf/snowboard, aproximação dentro do tubo.
- FTUE: personagem já na pista, um toque inicia em <5s; revive com janela limpa de 4s; resumo ágil e reinício em um toque.
