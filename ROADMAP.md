# Roadmap — FLOWSTATE (M0 → Soft Launch)

Versão 0.5 — 30/12/2026 (0.3: pivot mobile, QTEs e combos; 0.4: retenção; 0.5: hipótese de diferenciação e validação antecipada). Marcos sequenciais, **um de cada vez** (lição da VM saturada). Gate humano de feel nos marcos iniciais; **gate por métrica** do M3 em diante. Critério de matar/pivotar escrito antes de cada marco. Sem gate aprovado, o próximo marco não nasce.

## Direção de produto — uma linha de manobras multi-esporte

**Sinal humano (30/12/2026):** um amigo do Matheus, ao testar o Voo da Arara publicado na branch `feat/m0-voo-da-arara-manobras`, reagiu comparando-o sarcasticamente a Temple Run. Matheus também relatou saltos/deslizes involuntários ao tentar mover o personagem lateralmente ([issue #4](https://github.com/matheus-campelo/FLOWSTATE/issues/4)). São sinais qualitativos, não uma estimativa de mercado nem o gate formal de cinco pessoas. O candidato da branch tem parecer independente de 5,6/10; não confundir com aprovação do marco. Ver [relatório do candidato](https://github.com/matheus-campelo/FLOWSTATE/blob/c4cfa9c788d3aee23f8d3fe318ce77c41443ee92/docs/04-production/voo-m0/candidato.md).

**Hipótese:** FLOWSTATE é um jogo de construir a melhor linha de manobras em movimento, não somente sobreviver ao corredor. A mesma sequência planejada pelo polegar pode atravessar modalidades, preservando combo aberto, Flow e momentum. A escolha da rota, a execução da passagem e o pouso alteram materialmente as possibilidades da próxima modalidade. A transição é jogada, não assistida; uma execução imperfeita mantém a corrida, mas perde parte da oportunidade. O jogador deve querer procurar superfícies e criar a própria cena. Não alegar ineditismo: parkour, tricks, combos, biomas e veículos isoladamente já existem nos concorrentes ([mercado e ASO](docs/04-production/mercado-aso.md)).

**Pilares da experiência:** controle intencional com um polegar; cenário como playground (oportunidades, não só obstáculos); escolhas legíveis de linha segura versus arriscada, com consequências visíveis e caminhos viáveis; continuidade de cadeia e momentum entre esportes; domínio recompensado sem exigir execução perfeita para sobreviver. QTEs, câmera e arte reforçam a ação, nunca a substituem. Nenhuma mecânica extra entra só por parecer boa num checklist.

## M0 — Protótipo parkour jogável no celular

**Estado atual (31/12/2026 — ver [m0-voo-da-arara.md](docs/04-production/m0-voo-da-arara.md) e [barra-de-qualidade.md](docs/04-production/barra-de-qualidade.md)):**
- M0 inicial (`63bc915`, corredor 3-faixas `WorldRenderer`): **Nota 2/10** — **aposentado** (removidos `?classic=1`, `WorldRenderer`, `GameApp`, `RunnerAvatar`).
- Baseline intermediário (`6c3e8d6`): **Nota 4/10** — diagnosticado com "Síndrome de Subway Surfers", 7 falhas de hitbox, rampas auto-jump e ausência de combos/QTEs.
- **Fechamento técnico M0 na base unificada (31/12/2026 — `CODE & PROXY GATE PASS` / `PENDING PHYSICAL DEVICE`):**
  - Todas as 7 hitboxes calibradas para *player-favorable*, rampas manuais, `AraraInput` sem wipe de 105 ms, bitsets `Uint32Array(4)`, `FloatingOrigin`, `DeathCause` PT-BR, `"Quase"` PB, retry `< 1 s` com invariância de `renderer.info.memory`.
  - Playground cinético completo com cadeia aberta `ComboChain` (`Speed Vault`, `Wall-Run` `[58, 76]` + estêncil alvo `Wall-Kick` `[75, 84]`, `Bounce Awning` elástico, `Grind Rail`, `Zip Cable`, `Giro 360°`, `ON BEAT +25%`, `Cash-In` vs *bail* isolado), QTEs não-letais com `timeScale` (`train_pass`, `mural_exit`, `abyss_leap`, `shortcut_overtake`), abismo central aberto `(0.5, 2.2)`, `64` variações pós-volta 0, rival persistente > `378 m`, araras/bondinho/varais, câmera reativa + speed-lines + rastro de tinta + `steppedAnimation15Fps` e `window.__FLOWSTATE_DEBUG__`.
  - Proxy QA verde (`110` testes Vitest, `10.000` voltas contínuas + `10.000` chunks, `1,866 MB`, SwiftShader `58–92 DC` / `42k–57k tris` / `0` erros, `--native-gl` desktop `high` `98–108 fps` / `14,0–21,1 ms` p95 / `94 DC` e `medium` `13,9 ms` p95).
  - **Pendente antes de abrir o M1 (`PENDING PHYSICAL DEVICE`):** validação em **Galaxy A54 / iPhone 12** reais (`p95 <= 16,7 ms`, soak térmico 15–30 min) e teste com **5 pessoas de fora** (`>= 3/5` entendem em 5 s, morte justa e pedem "de novo") + auditoria final da barra de qualidade `>= 8,0`.

**Registro de 31/12/2026.** Matheus autorizou explicitamente o M0b isolado após a estabilização dos controles. A [reprodução controlada da issue #4](docs/04-production/m0-intencao.md) cobre a base unificada e os replays de regressão. Toque em aparelho, playtests e aprovação integral seguem pendentes. O [experimento de 278 m](docs/04-production/m0b.md) roda à parte do jogo padrão e não libera M1.

**Escopo:** zona de parkour nos telhados como playground cinético com duas rotas sobre a base unificada do Voo da Arara, rodando via Capacitor **em aparelho médio real** (engine decidida na ADR 0001; este marco é também o benchmark do critério de escape) (não só navegador): controles responsivos em retrato one-handed, cadeia inicial de combos de parkour com *cash-in* no pouso limpo, primeiros QTEs cinéticos não-letais em setpieces/atalhos, verticalidade e câmera dinâmica, identidade urbana viva, variedade contínua, velocidade crescente, hitboxes *player-favorable*, morte justa, presets de qualidade, orçamento de performance medido, CI + testes desde o primeiro commit.

**Sequência obrigatória de trabalho no M0:**
1. **Justiça e intenção dos controles**: reproduzir a [issue #4](https://github.com/matheus-campelo/FLOWSTATE/issues/4) com gestos reais, resolver sensibilidade lateral/ações verticais acidentais sem sacrificar manobras diagonais deliberadas, validar no aparelho. Não adicionar vocabulário gestual enquanto a direção básica não for confiável. Fechar os P0/P1 de controle e unificar a base.
2. **Playground cinético**: primeira oportunidade de manobra deliberada e recompensa legível em até 5 s (alvo de experiência a testar). Ao longo de toda a pista, alternar linhas de risco, superfícies encadeáveis, decisões de altura, velocidade e caminhos de recuperação; evitar trechos em que só se espera/desvia. O jogador deve identificar por que um percurso rende mais Flow ou chega mais rápido. Fazer o mesmo percurso de maneiras diferentes, incluindo uma linha segura divertida e viável.
3. **M0b — prova isolada de diferenciação**: somente após os controles justos e a base ativa unificada, e mediante autorização explícita do Matheus para iniciar o experimento, preparar um slice temporário de 15–25 s de parkour → skate. Uma parede/trem ou salto, passagem executável, pouso em skate e um único elo de grind ou equivalente. Combos e momentum atravessam a passagem; rota/qualidade do pouso determinam a possibilidade seguinte. Linha segura e falha recuperável continuam jogáveis. Não criar zona completa, progressão, novos esportes ou avançar a branch M1. É um experimento de M0 para testar a hipótese, não implementação de M1 nem sua aprovação antecipada. Descartável se não funcionar; jamais reutilizar a base greybox superada. Não reduz a régua do M0, não atribui nota de marco ao slice e não substitui a prova de hardware.

**Mecânicas neste marco (baratas, sem sistema novo):**
- **Perigo telegrafado:** todo obstáculo é legível (silhueta/cor distintas por tipo de ação exigida) **antes** do ponto de compromisso; morte tem que ser culpa percebida do jogador, nunca surpresa. Mesmo telegrafo nunca significa duas ações diferentes. Complementa as hitboxes *player-favorable* acima.
- **Retry instantâneo:** morte → correndo de novo em um toque, sem menu, sem recarregar cena (reset de estado em memória). *Proposta a medir no aparelho, não contrato:* alvo <1s do toque ao movimento (distinto da abertura ≤5s já contratada).
- **"Quase" na tela de resultado:** distância da corrida vs. recorde pessoal lado a lado, botão "de novo" logo abaixo. Sem near-miss fabricado — número real ou nada.

**Gate de feel:** 5 pessoas de fora jogam no celular sem tutorial. Passa se ≥3 entendem em 5s, morrem achando justo e pedem "de novo", com revisão independente **≥ 8,0 em todas as 4 dimensões** de [barra-de-qualidade.md](docs/04-production/barra-de-qualidade.md) (superando todos os Hard Caps: `≤ 3,0` greybox, `≤ 4,5` Voo da Arara atual e `≤ 5,0` anti-Subway Surfers) e orçamento técnico fechado (60 fps p95 real em GPU, abertura ≤5s). Retry lento ou morte "injusta" reprova o gate mesmo com fps bom.
**Gate de diferenciação (adicional, não substitui o gate de feel):** testar o slice com cinco pessoas novas, sem pitch, tutorial ou dicas antes da primeira partida. Primeiro perguntar “O que você fez no jogo?”, depois “O que você faz aqui que não faz nos outros runners?”. Registrar resposta literal, rota, ações voluntárias, primeira falha, dispositivo/preset e pedido espontâneo de repetição. Pelo menos 3/5 devem identificar espontaneamente construção de uma linha/encadeamento de manobras e efeito da passagem entre esportes, sem que a resposta seja fornecida pelo moderador. Só citar Temple Run/Subway Surfers ou só notar mudança de cenário não satisfaz o critério. Resultado N/D até o teste; amostra pequena é filtro qualitativo, não previsão de retenção. M0 só fecha com este gate **e** o gate de feel existente, revisão independente, prova de hardware e aprovação explícita de Matheus.

**Matar/pivotar:** se controles ou feel não fecharem após 2 iterações de tuning, reavaliar o loop/gramática gestual e a proposta de produto antes de adicionar zonas. Se a hipótese de diferenciação falhar, iterar a decisão e continuidade de manobras, não adicionar cosméticos ou QTEs decorativos; após duas iterações do slice sem sinal humano, pivotar ou cortar a ideia. Se o problema for de performance/latência comprovadamente técnica, acionar o critério de troca de rota (Unity) de [ADR 0001](docs/03-architecture/adr/0001-engine-selection.md). Trocar engine não resolve identidade. Sem feel no M0, não há FLOWSTATE.

## M1 — Skate + primeira transição

**Pré-condição:** Gate M0 integral aprovado (Voo da Arara ≥ 8/10 em todas as quatro dimensões, base unificada, prova humana de diferenciação do M0b, hardware real e aprovação de Matheus; proibido evoluir M1 sobre o `WorldRenderer` 3-faixas Nota 2). Até lá, M1 permanece congelado. O slice M0b não autoriza construir o M1.

**Código experimental e evidências anteriores (31/12/2026)**
- Zona Skate (`SKATE_PROFILE`, `SkateCourse` 16 variantes + 64 procedurais, `SkateRace`, `skate-tricks.ts`), `ZoneDirector` (`Parkour ↔ Skate`, pré-aquecimento `~15 s`, `"CRASH!"` QTE não-letal, carry-over de velocidade/`ComboChain` e `1,2 s` invulnerabilidade), `SkateRig` (`<= 2 DC`, `<= 1.500` tris), `SkateScenery` (`SKATE_PALETTE` pôr-do-sol, `<= 42 DC`), `AdaptiveMusicMixer` (`126 BPM`, crossfade quantizado ao compasso, `ON BEAT +25%`), `AraraAthlete` + `AraraScene` multi-zona e HUD/debug (`window.__FLOWSTATE_DEBUG__.triggerZoneTransition`) entregues e integrados.
- Proxy QA verde (`20` suítes / `127` testes Vitest, `test:solvability`, `1,945 MB` bundle, `visual-qa.mjs` `0` erros em `20` capturas incluindo `18-skate-crash-qte.png`, `19-skate-boardwalk.png` [`59 DC`, `17.664` tris] e `20-skate-grind-trick.png` [`59 DC`, `17.630` tris], retry multi-zona com `127` geometrias e `19` texturas invariantes; `--native-gl` `medium 135,2 fps / 13,7 ms p95`, `low 144,0 fps / 7,0 ms`, `minimal 144,2 fps / 7,0 ms`, `high 113,8 fps / 20,8 ms p95`). Validação humana e em Galaxy A54 / iPhone 12 físicos permanece declarada como `PENDING PHYSICAL DEVICE`.
**Escopo:** zona skate (ladeira/orla) protagonizando o **sistema completo de combos de manobras na pegada skate mobile de iPhone** (*True Skate* / *Touchgrind Skate* / estilo *THPS* adaptado para 1 mão em retrato): flicks/swipes direcionais no ar para manobras distintas (*kickflip, heelflip, shuvit, grab, spin*) + *ollie* com hold em rampas, conectados por **elos de continuidade** (*grind* em corrimão, *manual / nose-manual* e *revert*) em **cadeia aberta com *cash-in* (risco × recompensa)** — empilha nomes e multiplicador (`×1 → ×2 → ×3...`), banca em Flow/velocidade/Style Rank no pouso limpo e quebra o combo não bancado em pouso torto/*bail/stumble*. Inclui **QTE cinético coreografado (não-letal) na transição `Parkour → Skate` (`"CRASH!"`)** e em setpieces/atalhos da orla (gesto curto diegético em retrato com *hit-stop* curto + *slow-mo* leve opcional; errar nunca mata, acertar explode Flow e estende o combo). Primeiro look de cidade/orla aprovado em print.

**Mecânicas neste marco:**
- **Risco × recompensa em linha:** trechos com linha segura e linha arriscada visíveis **antes** da escolha, prêmio (moedas/Flow/near-miss) colado no perigo. Linha segura continua viável — se o risco paga tanto que o seguro morre, rebalancear. (O banco-ou-arrisca do combo já está coberto pelo *cash-in* acima; não duplicar.)
- **Sistemas que colidem, versão runner:** velocidade, combo e estado atravessam a transição e afetam a zona seguinte (ex.: entrar rápido no skate muda a linha do grind). Regra global simples, não script por trecho.

**Gate:** jogadores percebem a troca de esporte jogada (não uma cutscene/QTE isolado) e o encadeamento de combos de skate (risco × recompensa no *cash-in*) como pontos altos; demonstrar que estado de entrada altera a próxima linha, sem confusão de controle em retrato one-handed. Mostrar pelo menos duas execuções materialmente diferentes e um erro recuperável, com feedback humano e clip real.
**Matar/pivotar:** se a transição ou a leitura dos combos/QTEs confunde ou quebra o fluxo após tuning, redesenhar a fronteira e a janela gestual antes de adicionar zonas — eles são o diferencial, não enfeite.

## M2 — Surf + snowboard (as 4 zonas)

**Pré-condição:** a combinação parkour + skate já demonstrou diversão e diferenciação no gate M1; não ampliar por quantidade de modalidades.

**Código experimental e evidências anteriores (31/12/2026)**
- Zonas **Surf** (`SURF_PROFILE`, `SurfCourse`, `SurfRace`: `Cutback`, `Wave Aerial`, `Tube Ride / Pump` com fechamento telegrafado, `Duck Dive`, atalho da crista, Overdrive raro) e **Snowboard** (`SNOWBOARD_PROFILE`, `SnowboardCourse`, `SnowboardRace`: `snow_groomed`/`snow_powder` `0,85×`/`ice_patch` `1,18×`, `Indy/Method Grab`, `Backflip`, `360° Spin/Cab`, `Tuck`, `Edge Carve`, `Slalom Carve`, `Rail Grind`, atalho dos pinheiros, Overdrive raro) integradas no ciclo completo de 4 zonas (`Parkour → Skate → Surf → Snowboard → Parkour`) via `ZoneDirector`, `AraraAthlete` (`SurfSnowRig`), `AraraScene` (`SurfScenery` + `SnowboardScenery` + paletas `SURF_PALETTE`/`SNOWBOARD_PALETTE`), `AdaptiveMusicMixer` (4 stems a 126 BPM) e HUD/QTE/Overdrive.
- Proxy QA verde (`25` suítes / `149` testes Vitest incl. `four-zone-e2e.test.ts`, `test:solvability` com `10.000` combinações por esporte nas 4 modalidades, `2,067 MB` bundle, `visual-qa.mjs` `0` erros em `24` capturas incl. `21-surf-splash-qte.png` [`59 DC`, `17.630` tris], `22-surf-wave-tube.png` [`57 DC`, `15.416` tris], `23-snowboard-freeze-qte.png` [`58 DC`, `15.506` tris] e `24-snowboard-alpine.png` [`60 DC`, `19.734` tris], retry 4-zonas com `164` geometrias e `23` texturas invariantes; `--native-gl` `high 101,6 fps / 15,5 ms p95`, `medium 96,3 fps / 16,2 ms`, `low 101,2 fps / 16,6 ms`, `minimal 129,3 fps / 8,3 ms`). Validação em **Galaxy A54 / iPhone 12** reais, clip de 15 s e playtest humano permanecem declarados como `PENDING PHYSICAL DEVICE`.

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
2. **Gênero saturado / CPI caro** — runner compete com gigantes; mitigação: gate humano de diferenciação do M0b, linha multi-esporte com consequências jogáveis, clip e ASO desde o M2, soft launch barato antes de escalar.
3. **Retenção abaixo do benchmark** — mitigação: primeira sessão obsessiva, meta-game e live ops no M3, gate D1 antes de aquisição.
4. **Quatro zonas medíocres** — mitigação: sequencial com gate por zona; cortar é opção declarada.
5. **Review das lojas / políticas (ads, privacidade, ATT)** — mitigação: plugins nativos reais, consentimento desde o desenho, nada de "site embrulhado".
6. **Escopo de arte premium** — mitigação: look por zona travado em print, CC0 seletivo, orçamento de performance como contrato.
