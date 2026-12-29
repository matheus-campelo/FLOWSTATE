# ADR 0001 — Escolha da Engine Mobile

- **Status:** **Aceito** — decisão do Matheus em 29/12/2026: "Escolha o que terá melhor resultado sendo 100% desenvolvido por ia"
- **Data:** 2026-12-29

## Contexto
Infinite runner 3D cartoon estilo Hi-Fi Rush a 60 fps em Android/iOS intermediários (Galaxy A54 / iPhone 12), com SDKs comerciais mobile (ads, IAP, analytics), app ≤150 MB e iteração rápida. O projeto nasceu em Three.js (mundo aberto) e pivotou para runner mobile no mesmo dia.

## Opções Consideradas
1. **Three.js + Capacitor (WebView)** — **escolhida.** Prós: código puro TypeScript gerável/revisável por agente, sem editor GUI nem cena binária, testes headless e CI automatizáveis, reaproveita a stack, um código iOS/Android/web, iteração e A/B rápidos (build web = teste instantâneo), toon shader barato. Contras: teto de performance e latência de touch piores que nativo; GC/JIT podem dar hitch; risco de review na App Store se parecer "site embrulhado" (mitigável com plugins nativos reais).
2. **Unity 6 LTS (URP Forward)** — *recomendação do relatório Gemini 29/12/2026* (o relatório descarta a rota web). Argumentos dele: SDKs comerciais de primeira linha (AppLovin MAX, Unity IAP/StoreKit 2, UGS, FMOD), pipeline pensado para GPU mobile TBDR (Forward supera Deferred em ~9 ms em benchmark Arm citado; SRP Batcher, Adaptive Performance/ADPF, Addressables + Play Asset Delivery), profiling maduro em aparelho real (Profiler, FrameTimingManager, Memory Profiler), maior pool de contratação C# mobile, licença grátis até US$ 200k/ano (receita+funding) e runtime fee cancelada. Contras nossos: troca de stack/linguagem (C#), iteração mais lenta que web, build/CI mais pesados, termos de licença a acompanhar, e o relatório pressupõe equipe de 5–8 pessoas — nossa realidade é agente + Matheus, onde velocidade de iteração e custo de troca pesam diferente.
3. **Godot 4 (mobile)** — Prós: grátis, leve, exporta iOS/Android. Contras: ecossistema de ads/IAP/analytics mobile menor; o time já saiu do Godot no pivot (BROOMMATES).
4. **React Native / PWA empacotada** — descartadas: 3D de jogo fraco em RN; lojas tratam PWA pior e iOS é inviável como canal principal.

## Decisão
**Three.js + Capacitor.** Critério dominante, definido pelo Matheus: **melhor resultado sendo 100% desenvolvido por IA**. Nessa régua a rota web ganha com folga: código puro TypeScript (tudo é texto revisável e gerável por agente), sem editor GUI, sem cenas/prefabs binários, testes headless no navegador, iteração e CI totalmente automatizáveis, build web como ambiente de teste instantâneo. Unity/Godot exigem editor visual, assets e cenas binárias e fluxos de clique que degradam agente — o relatório Gemini 29/12/2026 recomenda Unity 6 LTS pelos SDKs, TBDR e profiling (argumentos registrados acima e válidos para uma equipe humana), mas não pondera esse critério.

**Critério de escape (mantido, escrito antes):** se o benchmark do M0 falhar em aparelho médio real — 60 fps estáveis (p95 ≤16,7 ms, orçamento sustentado ≤11 ms/frame) sem hitch, latência touch→resposta comparável a runner nativo em teste cego, base <140 MB e abertura ≤5 s, ads/IAP/analytics sem gambiarra que ameace review — **migra para Unity antes do M2**, aceitando o custo de editor porque a rota web provou não entregar. Sistemas nascem agnósticos de engine (HFSM, pooling, física determinística, config remota) para a troca custar semanas, não o projeto.

## Consequências
- **Positivas:** desenvolvimento 100% por IA sem gargalo de editor; M0 rápido e barato prova feel; código web serve para teste/A/B.
- **Riscos assumidos:** retrabalho se o critério de escape disparar; teto de WebView pode limitar zonas futuras — mitigado pelo gate cedo.
