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
