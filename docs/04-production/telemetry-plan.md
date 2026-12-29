# Plano de Telemetria e KPIs

Sem métrica não há gate. Evento novo nasce com nome, propriedades e pergunta que responde registrados — sem evento órfão. Privacidade: coletar o mínimo, consentimento/ATT e políticas das lojas desde o desenho; nada de dado pessoal sem necessidade declarada. Benchmarks e fontes: [mercado-aso.md](mercado-aso.md).

## KPIs alvo (soft launch)
| KPI | Meta p/ escalar | Excelente |
|---|---|---|
| Retenção D1 | ≥35% | ≥40% |
| Retenção D7 | ≥10% | ≥15% |
| CPI Android (mercados-teste) | ≤US$ 0,50 | ≤US$ 0,30 |
| Sessões/dia por jogador ativo | ≥3 | ≥5 |
| Crash-free sessions | ≥99,5% | ≥99,9% |
| LTV projetado | > CPI com margem declarada | — |

## Eventos essenciais
- `run_start` (personagem, equipamento, modo)
- `modality_transition` (origem, destino, perfeita: sim/não)
- `run_end` (distância, pontuação, causa da morte, bioma, fps_medio)
- `tutorial_step` / funil da primeira sessão (etapa, concluída, abandono)
- `death_by_obstacle` (zona, obstáculo — caça morte injusta)
- `ad_rewarded_complete` (posicionamento), `ad_interstitial_shown` (frequência)
- `iap_purchase` (sku, valor), `mission_complete`, `event_join`

A/B só com métrica primária, amostra mínima e critério de decisão declarados **antes** de rodar.
