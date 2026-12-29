# Economia, Monetização e Live-Ops

## 1. Moedas
- **Soft (moedas/Flow):** jogando, missões, conquistas. Compra cosmético e conveniência.
- **Hard:** IAP e marcos de temporada.

## 2. Monetização (sem pay-to-win — contrato)
- **Rewarded ads (opt-in):** revive (limitado por corrida), dobra recompensa, baú grátis, tentativa extra de evento. Espinha dorsal — no Subway Surfers, anúncios são ~80–85% da receita (fundadores, 2025; ver [mercado-aso.md](../04-production/mercado-aso.md)).
- **Interstitial com parcimônia:** só entre corridas, frequência teto em config remota, **nunca na primeira sessão**. Custo em retenção é A/B, não fé.
- **IAP cosmético:** personagens, roupas, pranchas/skates, trilhas, pacotes de moeda.
- **Passe leve:** trilha grátis generosa + premium cosmético/missões; temporada de 4–6 semanas casada com evento/zona temática.
- **Remove ads** como IAP único.
- Nada compra distância, velocidade ou invencibilidade permanente.

## 3. Live ops e retenção
- **Diário:** missão do dia, streak com recompensa crescente, baú por tempo.
- **Semanal:** evento com zona temática/modificador, ranking do evento.
- **Temporada (4–6 sem):** passe + cosméticos + zona/variação nova — motor de retorno e de destaque na loja.
- **A/B permanente:** primeira sessão, frequência de interstitial, preço de passe, dificuldade inicial. Métrica primária, amostra mínima e critério declarados **antes** de rodar.
- Tuning de negócio em **config remota**, nunca hardcoded sem caminho de mudança sem update.

## Monetização híbrida — relatório Gemini 29/12/2026

- **Mix alvo: 45–55% IAP / 45–55% IAA**, ARPDAU US$ 0,15–0,50. Vender conveniência, velocidade de coleção e autoexpressão — nunca poder obrigatório em placar.
- **Rewarded por intenção** (voluntário, atrelado ao momento): revive pós-queda com escudo de 3s, dobrador após corrida acima da média pessoal, test-drive de equipamento épico por 1 corrida, reroll de missão, baú diário. Teto de 2–3 ofertas naturais/sessão, anúncio pré-carregado (atraso >2s = abandono).
- **Intersticial bloqueado D0–D2** (protege FTUE/D1) e **desativado permanentemente após qualquer compra IAP**; para não-pagantes pós-D3: máx. 1 a cada 3 corridas, cooldown ≥180s, fechamento rápido. (Substitui a regra anterior "nunca na primeira sessão" — esta é mais forte.)
- **Passe de temporada (28 dias): US$ 4,99–6,99** — evitar a resistência observada em passe ~€10 (Subway Surfers City).
- **Starter pack** só após a primeira meta completada (D1/D2), nunca no primeiro minuto. Conjuntos cosméticos multi-esporte (traje+skate+prancha+snowboard+rastro+onomatopeias) e pacote sem anúncios forçados completam os âncoras.
- Conversão de referência (AppsFlyer via relatório): América do Norte 11,14% compra única / 5,08% recorrente; América Latina 6,51% / 3,09%. N/D para o nosso título até soft launch.
