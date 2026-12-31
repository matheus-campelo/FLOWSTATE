# Game Overview — FLOWSTATE (nome provisório)

Versão 0.5 — 30/12/2026. Pivot registrado: nasceu como mundo aberto AAA em Three.js; no mesmo dia o Matheus pivotou para **infinite runner mobile** e corrigiu o visual: **cartunesco estilo Hi-Fi Rush** (realismo fora do escopo). Documento vivo; decisão fora do repo não aconteceu.

## High Concept (Elevator Pitch)
Infinite runner mobile 3D estilizado onde a corrida é uma só e o esporte muda no caminho: **parkour → skate → surf → snowboard → parkour…** em zonas/biomas que se alternam sem loading, sem menu, sem parar. Sessões de **2–4 minutos** (ciclo completo pelos 4 biomas; relatório Gemini 29/12/2026), um polegar, hook nos **3 primeiros segundos**: o jogador já nasce correndo e encontra uma oportunidade deliberada de manobra nos primeiros 5 segundos (alvo a validar). A primeira passagem entre esportes no produto completo acontece antes de 30 segundos. O diferencial hipotético não é a troca visual de esporte, mas conectar a própria linha de manobras, Flow e momentum na passagem, alterando as possibilidades do próximo trecho. Fantasia: "crie a linha mais espetacular, sem quebrar o fluxo". Prova isolada de parkour → skate em M0b conforme o [roadmap](../../ROADMAP.md); M1 continua congelado até o gate integral aprovado.

**Meta declarada (Matheus, 29/12/2026):** "um banger na App Store e Play Store". **Honestidade:** banger é probabilidade baixa — Subway Surfers passa de 4,5 bilhões de downloads acumulados com mais de uma década de live ops e aquisição paga. Aqui "banger" vira metas mensuráveis (D1/D7, CPI, ASO, clip de 15s) e gates de matar/pivotar por métrica. Ver [mercado-aso.md](../04-production/mercado-aso.md).

Referências: *Subway Surfers* (estrutura/live ops), *Alto's Odyssey* (flow/paleta), *Temple Run* (leitura de obstáculo), *Rider* (um toque, física), *Snowboard Party* (nicho snowboard), **Hi-Fi Rush** (visual).

## Pilares de Design (Invioláveis)
1. **A linha multi-esporte é o jogo.** O jogador cria e prolonga a sequência escolhendo superfícies, rotas, momentum e manobras. A transição executada, com consequências no trecho seguinte, é a hipótese de diferencial. Se for só uma mudança de cenário ou cutscene, somos mais um runner. Validar com jogadores novos sem pitch.
2. **Um polegar, zero tutorial.** Swipe/tap/hold; entende jogando em 5 segundos. Primeira sessão sem conta, sem menu longo, sem download extra.
3. **Feel antes de gráfico.** Touch imediato, 60 fps em aparelho médio, morte justa ("foi minha culpa").
4. **Sessão curta, retorno fácil.** Corrida de 2–4 min (ciclo completo pelos 4 biomas), recompensa no fim, motivo claro para voltar amanhã.
5. **Justo por design.** Sem pay-to-win: dinheiro compra cosmético e conveniência, nunca vitória. Anúncio opt-in (rewarded) sempre que possível.

## Metas de Produto
| Aspecto | Definição |
|---|---|
| Plataformas | iOS e Android (alvo mínimo: intermediários de ~3 anos atrás; referência Galaxy A54 / iPhone 12) |
| Orientação | Retrato presumido (one-handed); confirmar em teste de controle no M0 — ADR 0002 se houver dúvida real |
| Sessão alvo | 2–4 min por corrida (ciclo completo); ≥3 sessões/dia por jogador ativo |
| Monetização | F2P: rewarded ads + IAP cosmético + passe leve + remove-ads (ver [04-economy-and-liveops.md](04-economy-and-liveops.md)) |
| Tamanho inicial | ≤150 MB (meta 100 MB); abertura até jogar ≤5 s |
| Performance | 60 fps estáveis em aparelho médio (p95 frame ≤16,7 ms) |

## Metas "banger" em número (soft launch)
| Métrica | Mínima p/ escalar | Excelente |
|---|---|---|
| Retenção D1 | ≥35% | ≥40% |
| Retenção D7 | ≥10% | ≥15% |
| CPI Android (mercados-teste) | ≤US$ 0,50 | ≤US$ 0,30 |
| Crash-free | ≥99,5% | ≥99,9% |

Abaixo da mínima após iterações declaradas no [ROADMAP](../../ROADMAP.md): pivotar ou matar.

## Meta-loop — relatório Gemini 29/12/2026

- **3 missões simultâneas** cruzando modalidades, ligadas a **multiplicador permanente** de 1× até 30× (lição Subway Surfers).
- Garagem multi-esporte: 4 equipamentos + 4 power-ups universais; perk utilitário leve, placar por habilidade.
- **Daily Triathlon Run:** semente procedural diária global, ligas assíncronas de 30 jogadores, promoção semanal.
- **Temporadas de 28 dias** com passe gratuito/premium e eventos semanais de 7 dias; 2 temporadas pré-produzidas antes do lançamento global.
- Posicionamento: **hybrid-casual** (não hypercasual) — profundidade e meta desde o desenho, monetização híbrida. Ver [mercado-aso.md](../04-production/mercado-aso.md).
