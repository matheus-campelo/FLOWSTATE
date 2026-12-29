# Core Loop, Meta Loop e Controles

> **Teste jogável do M0** · [Voo da Arara](../04-production/m0-voo-da-arara.md) usa arraste contínuo com gesto vertical no mesmo toque. O arco decide o duelo aos 360 m e a corrida prossegue. As trocas discretas abaixo continuam em `?classic=1`.

## 1. Core Loop (dentro da corrida, 2–4 min)
Nasce correndo → desvia, salta, desliza, coleta moedas/Flow → zona muda e o esporte troca em movimento (manobra de transição pontua) → velocidade e densidade de obstáculo sobem → erro encerra (ou revive por rewarded/IAP limitado) → resultado com distância, Flow, missão progredida e botão gigante de **"de novo"**. Near-miss pontua e celebra — risco calculado é a graça.

## 2. Meta Loop (dias/semanas)
Missões diárias/semanais → moedas e Flow → cosméticos (roupa, pranchas, skates, trilhas) e personagens → ranking de distância (amigos/global) → eventos sazonais/zonas temáticas → passe leve de temporada. Progressão nunca trava a corrida: desbloqueio é cosmético ou variação lateral (trade-off, nunca estritamente melhor).

## 3. Controles touch (gramática única, sensação por zona)
| Gesto | Ação geral | Variação por zona |
|---|---|---|
| Swipe ←/→ | Trocar de linha / carvar | Surf/snow: inclinação contínua |
| Swipe ↑ | Saltar | Skate: ollie curto |
| Swipe ↓ | Slide / descer rápido | Surf: desce a parede |
| Tap | Ação contextual | Surf: cutback; no ar: manobra |
| Hold | Carregar / sustentar | Ollie maior, tubo, wall-run |
| Tilt (opcional, desligado) | Direção fina | Só se teste mostrar ganho; nunca obrigatório |

## 4. Ergonomia e justiça (contrato)
- **Latência:** input → resposta visual no mesmo frame sempre que possível; morte injusta por latência é o defeito nº 1 a caçar.
- **Input buffering:** gesto 100–150 ms antes do ponto ideal ainda conta.
- **Coyote time:** 80–120 ms ao sair de bordas/rampas.
- Dificuldade sobe por distância/tempo com teto legível; padrões de biblioteca curada e validada como vencível (nunca aleatório puro que cria parede impossível). Toda morte explicável pelo jogador.

## Design de corrida — relatório Gemini 29/12/2026

- **Style Rank D → C → B → A → S → S+**, multiplicando pontos de manobra de 1× a 8× (near-miss <0,35 m, vault, grind, manobra).
- **ON BEAT +25%:** ação perto da batida ganha selo e bônus, **sem punir** quem joga sem fone ou fora do ritmo.
- **Curva sawtooth (dente de serra)** por bioma: 5–8s de ambientação segura pós-transição → escala 15–20s → clímax risco-recompensa ~10s → portal de transição como alívio/pico. Piso e teto sobem a cada ciclo completo. Velocidade/obstáculos derivam de curva em **segundos de intervalo**, nunca metros fixos.
- **Transição a cada 35–45s** (600–900 m); corrida típica de **2–4 min** percorre os 4 esportes (ciclo completo). Primeira transição continua <30s na primeira corrida.
- **Retrato one-handed** como orientação principal (terço inferior = zona do polegar); paisagem/Bluetooth pós-soft-launch como acessibilidade.
- **Vocabulário unificado: 4 swipes + hold** nos 4 esportes; o que muda é gravidade, inércia, câmera e tradução do gesto (tabela em [02-modalities-spec.md](02-modalities-spec.md)).
- **Tolerância de input:** coyote time **100 ms**, input buffer **160–180 ms** (acima do padrão de teclado, pela imprecisão tátil), **soft stumble** (raspar <0,18 m quebra combo e solta faísca; só morre na 2ª raspagem em 3s), **hit-stop 40–50 ms** em perfect landing/transição (70–100 ms só em overdrive/quebra de escudo; ≥150 ms vira sensação de lag). Janelas em segundos (dt), nunca frames fixos.
- **Câmera:** FOV dinâmico **60° → 72°** (pico snowboard/overdrive), Dutch angle 4–8° no carving surf/snowboard, aproximação dentro do tubo.
- FTUE: personagem já na pista, um toque inicia em <5s; revive com janela limpa de 4s; resumo ágil e reinício em um toque.
