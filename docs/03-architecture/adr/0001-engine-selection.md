# ADR 0001 — Escolha da Engine Mobile

- **Status:** Proposto (decisão pendente de benchmark do M0 — não fingir decisão fechada)
- **Data:** 2026-12-29

## Contexto
Infinite runner 3D cartoon estilo Hi-Fi Rush a 60 fps em Android/iOS intermediários (Galaxy A54 / iPhone 12), com SDKs comerciais mobile (ads, IAP, analytics), app ≤150 MB e iteração rápida. O projeto nasceu em Three.js (mundo aberto) e pivotou para runner mobile no mesmo dia.

## Opções Consideradas
1. **Three.js + Capacitor (WebView)** — *recomendação atual.* Prós: reaproveita a stack, um código iOS/Android/web, iteração e A/B rápidos (build web = teste instantâneo), toon shader barato. Contras: teto de performance e latência de touch piores que nativo; GC/JIT podem dar hitch; risco de review na App Store se parecer "site embrulhado" (mitigável com plugins nativos reais).
2. **Unity (URP)** — *plano B.* Prós: padrão da indústria mobile, performance, ads/IAP/analytics maduros, builds/ASO provados. Contras: troca de stack/linguagem (C#), build mais pesado, licença/termos a acompanhar, iteração mais lenta.
3. **Godot 4 (mobile)** — Prós: grátis, leve, exporta iOS/Android. Contras: ecossistema de ads/IAP/analytics mobile menor; o time já saiu do Godot no pivot (BROOMMATES).
4. **React Native / PWA empacotada** — descartadas: 3D de jogo fraco em RN; lojas tratam PWA pior e iOS é inviável como canal principal.

## Decisão
**Proposta:** começar em **Three.js + Capacitor** no M0, desenhando para o teto da WebView ([mobile-performance.md](../mobile-performance.md)). A decisão só fecha após o benchmark do M0 em aparelho real.

**Critério de troca (escrito antes):** migrar para Unity se, após tuning sério, qualquer um falhar no aparelho de referência: 60 fps estáveis (p95 ≤16,7 ms) sem hitch perceptível; latência touch→resposta comparável a runner nativo em teste cego de feel; app ≤150 MB e abertura ≤5 s; ads/IAP/analytics sem gambiarra que ameace review. Trocar no M1 custa semanas; depois do soft launch custa o projeto.

## Consequências
- **Positivas:** M0 rápido e barato prova feel antes de compromisso de engine; código web serve para teste/A/B.
- **Riscos assumidos:** retrabalho se o critério de troca disparar; teto de WebView pode limitar zonas futuras — mitigado pelo gate cedo.
