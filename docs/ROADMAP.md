# Roadmap — FLOWSTATE

Versão 0.1 — 29/12/2026. Marcos sequenciais, **um de cada vez** (lição da VM saturada no BROOMMATES). Cada marco termina em gate humano de diversão com critério de matar/pivotar escrito antes de começar. Sem gate aprovado, o próximo marco não nasce.

## M0 — Protótipo de movimento parkour

**Escopo:** uma quadra vertical (prédios, telhados, becos) em caixa cinza com luz decente; correr, saltar, escalar, vault, slide, rolamento; câmera terceira pessoa; spike Rapier vs. controller custom; presets de qualidade e orçamento de performance medidos desde aqui; CI + testes desde o primeiro commit.

**Gate de diversão:** 5 pessoas de fora jogam 10 min sem tutorial longo. Passa se ≥3 encadeiam uma linha de telhados sem instrução e pedem para continuar.
**Matar/pivotar:** se o movimento não diverte em caixa cinza após 2 iterações de tuning, pivotar controle/câmera antes de qualquer outro sistema. Sem parkour divertido, não há FLOWSTATE.

## M1 — Skate na mesma cidade

**Escopo:** skate na quadra do M0 expandida (ladeira, skatepark natural); montar/desmontar em movimento; ollie, grind, slide, manual; transição parkour↔skate pontuando Flow.

**Gate:** jogadores alternam de modo por vontade própria durante a sessão e a transição não quebra o fluxo (observado, não perguntado).
**Matar/pivotar:** se skate for só "parkour mais rápido", redesenhar sensação ou cortar o modo e fortalecer o parkour.

## M2 — Costa e surf

**Escopo:** praia, píer e mar com ondas de Gerstner jogáveis (mesma função GPU/CPU), sets, vento/marés básicos; prancha com flutuação e carving; transição skate/parkour→surf pelo píer; primeiro look "hora dourada" aprovado em print.

**Gate:** jogador de fora pega uma onda, desce a parede e faz uma curva sem instrução em ≤5 tentativas — e quer pegar outra.
**Matar/pivotar:** onda que não empurra não é surf. Se após tuning sério a sensação não vier, pivotar para wake/kite ou reduzir surf a modo secundário declarado.

## M3 — Montanha e snowboard

**Escopo:** montanha com neve dinâmica (powder/gelo, rastro, spray), vila na base, teleférico jogável; descida completa montanha→vila→cidade sem loading (streaming provado em movimento).

**Gate:** descida completa sem hitch perceptível e sem tédio (sessão observada); jogadores escolhem descer de novo por outra linha.
**Matar/pivotar:** se o streaming não segurar o fluxo, reduzir escala do vale antes de reduzir qualidade do movimento.

## M4 — Mundo conectado e dinâmico

**Escopo:** vale completo (~2×2 km denso), 3 zonas ligadas, clima/dia-noite/marés funcionando como sistema, progressão de Flow/equipamentos, desafios, cosméticos básicos, polimento visual por zona contra referências aprovadas.

**Gate:** sessão de 20 min com gente de fora: encadeia ≥3 modos, entende condições dinâmicas sem explicação e diz que jogaria de novo amanhã.
**Matar/pivotar:** se o mundo conectado diluir a diversão dos modos isolados, lançar por zonas e conectar depois.

## Pós-M4 (só com tração provada)

Multiplayer (fantasmas → descer junto), desafios semanais, fotogrametria própria, Steam, monetização cosmética. Nada disso entra no escopo antes do M4 passar.

## Riscos técnicos ordenados

1. **Onda surfável convincente** (geometria + física + sensação) — maior risco de design e técnica; por isso surf é M2, cedo o bastante para pivotar.
2. **Streaming sem hitch** em mundo contínuo no navegador (memória, GC, compilação de shader) — mitigação: chunks, orçamento por frame, pré-compilação, vale pequeno e denso.
3. **Sensação de movimento** nos 4 modos com um corpo só — mitigação: máquina de estados por modo, tuning com gate humano, trapaça boa declarada.
4. **Performance WebGPU vs. fallback WebGL2** — dois caminhos de render para manter; mitigação: presets e features degradáveis por design.
5. **Escopo de arte realista** — realismo devora tempo; mitigação: CC0/fotogrametria, referência travada, arte final só pós-gate de cada modo.
6. **Animação procedural convincente** — IK e blends mal feitos quebram o realismo mais que textura fraca; mitigação: orçamento de tempo próprio no M0/M1.
