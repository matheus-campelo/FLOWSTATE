# Roadmap — FLOWSTATE (M0 → Soft Launch)

Versão 0.4 — 30/12/2026 (0.3: pivot mobile + QTEs cinéticos & combos de manobras; 0.4: mecânicas de retenção incorporadas, ver nota de fonte). Marcos sequenciais, **um de cada vez** (lição da VM saturada). Gate humano de feel nos marcos iniciais; **gate por métrica** do M3 em diante. Critério de matar/pivotar escrito antes de cada marco. Sem gate aprovado, o próximo marco não nasce.

## M0 — Protótipo parkour jogável no celular

**Estado atual calibrado pelo Matheus (29/12/2026 — ver [barra-de-qualidade.md](docs/04-production/barra-de-qualidade.md)):**
- M0 inicial (`63bc915`, corredor 3-faixas em `WorldRenderer`): **Nota 2/10** (greybox abstrato, 923/1.000 mortes < 6 s).
- [Voo da Arara](docs/04-production/m0-voo-da-arara.md) (`6c3e8d6`, direção contínua, cidade costeira, PBR adaptativo e duelo opcional de 360 m): **Nota 4/10** — salto real em identidade inicial e abertura segura, mas **ainda abaixo do gate M0** por sofrer da **"Síndrome de Subway Surfers"** (~80% da corrida desviando de obstáculos passivos em corredor reto, câmera rígida, sem vocabulário de manobras ativas encadeáveis nem identidade cinética própria), além de falhas em gameplay/agência (rampas auto-jump roubando bônus manual, zero combo, baixa rejogabilidade pós-1ª volta), densidade/curiosidade do mapa (trechos de 53 m e 86 m vazios, falta do abismo central na bifurcação, props esquemáticos), **7 falhas de hitbox desfavoráveis ao jogador** e ausência de medição real de 60 FPS em GPU de celular. [Assistir à corrida](docs/04-production/referencias/voo-da-arara.mp4) · [Ver a proposta visual de cinco páginas](docs/04-production/referencias/FLOWSTATE-Voo-da-Arara.pdf).
- **Próximo passo obrigatório (antes de abrir o M1):** elevar o Voo da Arara de **4 → ≥ 8/10** na base unificada, quebrando o **Hard Cap `≤ 5,0` ("Síndrome de Subway Surfers")** — corrigir as 7 hitboxes para *player-favorable*, transformar a cidade em playground cinético com **cadeia inicial de combos de parkour** (*speed vault* com timing → *wall-run* / *wall-kick* com janela visual → toldo elástico/corrimão → manobra aérea → *landing roll / dive-to-slide boost*, mantendo cadeia aberta com multiplicador `×1 → ×2 → ×3...` e *cash-in* em Flow/velocidade no pouso limpo vs. quebra no *bail/stumble*), introduzir os **primeiros QTEs cinéticos não-letais** em setpieces de ápice (passagem sobre o trem, saída do mural, salto sobre o abismo e atalhos/ultrapassagens — gesto curto diegético em retrato com câmera dinâmica, *hit-stop* curto e *slow-mo* leve opcional; **nunca mata por erro**: falhar entrega a linha padrão/lenta, acertar no timing dispara manobra assinatura, burst de Flow e estende o combo), entregar **dinamismo real** (verticalidade entre níveis, câmera reativa com *banking*/abertura no vazio, *hit-stop*/*speed lines*/rastros de tinta, eventos vivos da cidade) e **identidade inconfundível de FLOWSTATE** (teste dos 2 s sem logo, arte de rua guiando gameplay, poses acrobáticas estilizadas e pulsação rítmica diegética), além de adensar mapa/abismo e provar 60 FPS reais no celular. A decisão sobre a competição contra rival depende do teste com e sem rival após essa elevação.

**Escopo:** zona de parkour nos telhados como playground cinético com duas rotas sobre a base unificada do Voo da Arara, rodando via Capacitor **em aparelho médio real** (engine decidida na ADR 0001; este marco é também o benchmark do critério de escape) (não só navegador): controles responsivos em retrato one-handed, cadeia inicial de combos de parkour com *cash-in* no pouso limpo, primeiros QTEs cinéticos não-letais em setpieces/atalhos, verticalidade e câmera dinâmica, identidade urbana viva, variedade contínua, velocidade crescente, hitboxes *player-favorable*, morte justa, presets de qualidade, orçamento de performance medido, CI + testes desde o primeiro commit.

**Mecânicas neste marco (baratas, sem sistema novo):**
- **Perigo telegrafado:** todo obstáculo é legível (silhueta/cor distintas por tipo de ação exigida) **antes** do ponto de compromisso; morte tem que ser culpa percebida do jogador, nunca surpresa. Mesmo telegrafo nunca significa duas ações diferentes. Complementa as hitboxes *player-favorable* acima.
- **Retry instantâneo:** morte → correndo de novo em um toque, sem menu, sem recarregar cena (reset de estado em memória). *Proposta a medir no aparelho, não contrato:* alvo <1s do toque ao movimento (distinto da abertura ≤5s já contratada).
- **"Quase" na tela de resultado:** distância da corrida vs. recorde pessoal lado a lado, botão "de novo" logo abaixo. Sem near-miss fabricado — número real ou nada.

**Gate de feel:** 5 pessoas de fora jogam no celular sem tutorial. Passa se ≥3 entendem em 5s, morrem achando justo e pedem "de novo", com revisão independente **≥ 8,0 em todas as 4 dimensões** de [barra-de-qualidade.md](docs/04-production/barra-de-qualidade.md) (superando todos os Hard Caps: `≤ 3,0` greybox, `≤ 4,5` Voo da Arara atual e `≤ 5,0` anti-Subway Surfers) e orçamento técnico fechado (60 fps p95 real em GPU, abertura ≤5s). Retry lento ou morte "injusta" reprova o gate mesmo com fps bom.
**Matar/pivotar:** feel ou performance não fecham após 2 iterações de tuning → aciona o critério de troca de rota (Unity) de [ADR 0001](docs/03-architecture/adr/0001-engine-selection.md) antes de gastar mais. Sem feel no M0, não há FLOWSTATE.

## M1 — Skate + primeira transição

**Pré-condição:** Gate M0 aprovado (Voo da Arara ≥ 8/10 e base unificada; proibido evoluir M1 sobre o `WorldRenderer` 3-faixas Nota 2).
**Escopo:** zona skate (ladeira/orla) protagonizando o **sistema completo de combos de manobras na pegada skate mobile de iPhone** (*True Skate* / *Touchgrind Skate* / estilo *THPS* adaptado para 1 mão em retrato): flicks/swipes direcionais no ar para manobras distintas (*kickflip, heelflip, shuvit, grab, spin*) + *ollie* com hold em rampas, conectados por **elos de continuidade** (*grind* em corrimão, *manual / nose-manual* e *revert*) em **cadeia aberta com *cash-in* (risco × recompensa)** — empilha nomes e multiplicador (`×1 → ×2 → ×3...`), banca em Flow/velocidade/Style Rank no pouso limpo e quebra o combo não bancado em pouso torto/*bail/stumble*. Inclui **QTE cinético coreografado (não-letal) na transição `Parkour → Skate` (`"CRASH!"`)** e em setpieces/atalhos da orla (gesto curto diegético em retrato com *hit-stop* curto + *slow-mo* leve opcional; errar nunca mata, acertar explode Flow e estende o combo). Primeiro look de cidade/orla aprovado em print.

**Mecânicas neste marco:**
- **Risco × recompensa em linha:** trechos com linha segura e linha arriscada visíveis **antes** da escolha, prêmio (moedas/Flow/near-miss) colado no perigo. Linha segura continua viável — se o risco paga tanto que o seguro morre, rebalancear. (O banco-ou-arrisca do combo já está coberto pelo *cash-in* acima; não duplicar.)
- **Sistemas que colidem, versão runner:** velocidade, combo e estado atravessam a transição e afetam a zona seguinte (ex.: entrar rápido no skate muda a linha do grind). Regra global simples, não script por trecho.

**Gate:** jogadores percebem a troca de esporte (com QTE) e o encadeamento de combos de skate (risco × recompensa no *cash-in*) como pontos altos (observado: reação/clip), sem confusão de controle em retrato one-handed.
**Matar/pivotar:** se a transição ou a leitura dos combos/QTEs confunde ou quebra o fluxo após tuning, redesenhar a fronteira e a janela gestual antes de adicionar zonas — eles são o diferencial, não enfeite.

## M2 — Surf + snowboard (as 4 zonas)

**Escopo:** surf (parede de onda, tubo, cutback) e snowboard (carving, powder/gelo, spray) estendendo o **sistema de combos de manobras encadeados com elos e *cash-in*** para o ciclo completo (*cutback → aerial → tubo* no Surf; *grab → backflip/360° → edge carve* no Snowboard) e **QTEs cinéticos não-letais nas 4 transições** (`"CRASH!"`, `"SPLASH!"`, `"FREEZE!"`, `"DROP!"`) e setpieces cinematográficos; ciclo completo de zonas alternando; looks das 4 zonas aprovados; **clip de 15s** de gameplay real com transição QTE + sequência de combos produzido como entregável do marco.

**Mecânicas neste marco:**
- **Atalho escondido por zona:** uma linha rápida opcional com pista visual pequena (moeda fora da linha, vão, corrimão improvável), que exige habilidade para usar — recompensa em Flow/tempo, contável no clip. Distinto dos atalhos com QTE acima: aqui a descoberta é o prêmio. Escondido demais = ninguém acha; óbvio demais = vira linha normal.
- **Tensão e alívio auditados por zona:** a curva sawtooth já especificada (ambientação → escala → clímax → portal) é conferida zona a zona em playtest; zona sem respiro ou sem pico é retunada aqui, não no M3.
- **Power spike (overdrive) raro:** janela curta de invencibilidade/velocidade com aviso claro antes de acabar; raro o bastante para não virar estado normal. Reusa hit-stop/FOV já especificados, sem número novo.

**Gate:** corrida completa de 2–3 min sem tédio com gente de fora + clip que estranhos entendem e acham bonito sem narração.
**Matar/pivotar:** zona que não diverte isolada é refeita ou cortada (3 zonas excelentes > 4 medíocres). Clip que não vende = problema de câmera/direção, resolver aqui, não no marketing.

## M3 — Meta-game, monetização e analytics

**Escopo:** missões diárias/semanais, moedas/Flow, cosméticos e loja, rewarded ads + interstitial parcimonioso + IAP (cosmético, remove-ads, passe leve), ranking, config remota, analytics de funil/retenção, A/B ligado. Teste fechado com usuários reais (centenas).

**Mecânicas neste marco (meta, nunca no M0–M2):**
- **Fantasma do recorde:** marcador/fantasma translúcido da melhor corrida (ou só o marcador de distância, se o replay custar performance) com diferença ao vivo. Oponente é o próprio recorde — nunca só o recorde mundial.
- **Escolha 1 de 3 entre corridas:** perks que mudam comportamento (não +x% genérico), sem opção dominante; se uma escolha vence sempre, não é escolha. Pausa fora da corrida, nunca interrompe o fluxo.
- **Sinergia por tags:** perks/equipamentos com tags que reagem entre si (ex.: grind alimenta tubo), com alguns combos fortes de propósito — balancear até nada ser forte mata a graça.
- **Recompensa surpresa com piso:** baú/caixa sempre entrega algo, prêmio grande raro com garantia após sequência longa (pity). **Nunca vender a surpresa por dinheiro real** — isso é aposta, não diversão, e conflita com a monetização justa do AGENTS.md.
- **Um recurso, dois usos (avaliar):** Flow gasto em revive **ou** em boost/perk, ganho jogando bem e escasso o bastante para forçar escolha. Só entra se não virar pay-to-win disfarçado; decisão registrada antes de implementar.

**Gate por métrica (teste fechado):** D1 ≥ 38%, sessões/dia ≥ 3, crash-free ≥ 99,5%, primeira sessão sem abandono massivo no funil.
**Matar/pivotar:** D1 < 30% após iterações declaradas de onboarding/dificuldade → pivotar loop ou matar antes de gastar com aquisição. Anúncio que derruba retenção é reduzido, não defendido.

## M4 — Soft launch

**Escopo:** lançamento em mercados-teste (ex.: Brasil + 2–3 países de CPI barato), ASO completo (ícone, screenshots, vídeo, keywords — ver [mercado-aso.md](docs/04-production/mercado-aso.md)), criativos de anúncio a partir do clip de 15s, aquisição paga pequena e medida, live ops semanal rodando.

**Gate por métrica:** D1 ≥ 38%, D7 ≥ 12%, CPI Android ≤ US$ 0,50 nos mercados-teste, LTV projetado > CPI com margem declarada.
**Escalar/pivotar/matar:** bateu a meta → lançamento global + escala de aquisição e live ops. Perto → iterações de ASO/criativo/onboarding com orçamento teto. Longe → matar ou pivotar gênero/tema reaproveitando a base. Decisão registrada com os números, sem apego.

No M4, as telas de resultado/retry e o "quase" entram no A/B de onboarding: são as alavancas de retenção mais baratas de testar com tráfego real.

## Nota de fonte — mecânicas incorporadas em 30/12/2026

Checklist de 20 mecânicas de [luisMDev/game-mechanics-skill](https://github.com/luisMDev/game-mechanics-skill) (transcrição não-oficial de post de @gognaa no X, 29/12/2026; repo sem arquivo de licença — ideias adaptadas com atribuição, texto não copiado). Já existiam e **não foram duplicadas**: combo meter = Style Rank/combos com *cash-in* (banco-ou-arrisca já coberto), perfect timing = ON BEAT + QTEs cinéticos, tensão/alívio = curva sawtooth, risco calculado = near-miss. Incorporadas acima: perigo telegrafado, retry instantâneo e "quase" (M0); risco×recompensa em linha e sistemas que colidem (M1); atalho escondido, auditoria tensão/alívio e power spike (M2); fantasma, escolha 1 de 3, sinergia, recompensa surpresa e um-recurso-dois-usos (M3). **Descartadas por não se aplicarem a runner mobile single-player:** hard counters (sem combate/inimigos), comeback estilo Mario Kart (sem oponentes; o soft stumble já cumpre o papel), closing space (velocidade/densidade crescentes já fazem esse trabalho) e tools that open the world (metroidvania; travaria a transição, que é o diferencial). Números da fonte (janelas, probabilidades) não foram adotados — valem os já especificados; o único alvo novo, retry <1s, está marcado como proposta a medir.

## Pós-soft-launch (só com tração provada)

Eventos sazonais grandes, zonas temáticas novas, personagens, ranking social, passe de temporada completo, parcerias de marca de esporte. Nada disso antes do M4 passar.

## Riscos ordenados

1. **WebView não entregar feel/60 fps** em aparelho médio — mitigação: M0 no celular + critério de troca de rota escrito.
2. **Gênero saturado / CPI caro** — runner compete com gigantes; mitigação: hook de transição, clip viral, ASO e criativo desde o M2, soft launch barato antes de escalar.
3. **Retenção abaixo do benchmark** — mitigação: primeira sessão obsessiva, meta-game e live ops no M3, gate D1 antes de aquisição.
4. **Quatro zonas medíocres** — mitigação: sequencial com gate por zona; cortar é opção declarada.
5. **Review das lojas / políticas (ads, privacidade, ATT)** — mitigação: plugins nativos reais, consentimento desde o desenho, nada de "site embrulhado".
6. **Escopo de arte premium** — mitigação: look por zona travado em print, CC0 seletivo, orçamento de performance como contrato.
