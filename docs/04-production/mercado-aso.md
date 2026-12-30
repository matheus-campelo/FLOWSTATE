# Mercado e ASO — FLOWSTATE

Versão 0.1 — 29/12/2026. Números com fonte e data da consulta (29/12/2026); onde não deu para verificar, **N/D** declarado. Benchmark de mercado não é promessa: é a régua contra a qual o soft launch decide escalar, pivotar ou matar.

## 1. Concorrentes: o que cada um ensina

| Jogo | O que ensina | O que não copiar |
|---|---|---|
| **Subway Surfers** (SYBO, 2012) | O teto do gênero: >4,5 bilhões de downloads acumulados (2025), ~187–191 milhões de downloads só em 2025 (AppMagic via PocketGamer.biz/Mobilegamer.biz), ~100–150M jogadores/mês; receita ~80–85% de anúncios (interstitial + rewarded), resto IAP (fundadores, via RevenueCat Sub Club, out/2025). Live ops de eventos/cidades por mais de uma década. Lição: runner vive de retenção + anúncio opt-in + evento constante, não de lançamento | Escala e orçamento de aquisição; visual cartoon datado — nosso cartoon é gráfico estilo Hi-Fi Rush, posicionamento premium |
| **Alto's Odyssey** (Snowman) | Beleza e paleta que muda emocionam e geram clip/print compartilhável; flow sem punição dura retém público que odeia runner frenético | Monetização e live ops fracas para o nosso objetivo; minimalismo que pode esconder obstáculo |
| **Temple Run** (Imangi) | Leitura de obstáculo e gesto (swipe) viraram gramática universal do gênero; perseguição cria urgência nos 3 primeiros segundos | Repetição de cenário; pouca evolução de meta-game |
| **Rider** (Ketchapp) | Um toque + física = clip viral e CPI baixo em hyper-casual; simplicidade extrema testa criativo rápido | Profundidade e retenção de longo prazo limitadas |
| **Snowboard Party** (Ratrod) | Nicho snowboard mobile existe e paga por cosmético/equipamento; carving legível em touch é viável | Produção e ASO datados; é nicho, não banger — prova demanda do tema, não do formato |

Números detalhados de Alto's Odyssey, Temple Run, Rider e Snowboard Party (downloads/receita atuais): **N/D** nesta consulta — levantar via Sensor Tower/AppMagic antes do soft launch se forem usados em decisão.

### Checagem de diferenciação (30/12/2026)
Após o playtest informal com comparação a Temple Run, confrontamos a hipótese com referências diretas: [Temple Run 2](https://apps.apple.com/to/app/temple-run-2/id572395608) inclui corrida e desafios de carrinho/tirolesa; [Vector](https://play.google.com/store/apps/details?id=com.nekki.vector) oferece parkour e diversidade de movimentos; [Alto's Odyssey](https://altosodyssey.com/press/) usa combos de um toque, física, biomas e wall-riding; [Ski Safari 2](https://apps.apple.com/us/app/ski-safari-2/id952555810) combina manobras e locomoções distintas. Isso não é busca exaustiva de mercado. Não vender “quatro esportes” como monopólio de inovação: testar se o encadeamento contínuo de decisões/manobras que atravessa modalidades é percebido como próprio do FLOWSTATE. Gate humano antecipado no [roadmap](../../ROADMAP.md).

## 2. O que faz um runner estourar (e a probabilidade honesta)

**Probabilidade:** baixa. Hyper-casual foi o único segmento a crescer em downloads em 2025 (22,05 bilhões de installs, Sensor Tower via compilação consultada em 29/12/2026), mas a cauda é brutal: milhares de runners disputam o mesmo CPI e quase nenhum vira Subway Surfers. "Banger" não se promete; aumenta-se a chance com:

1. **Hook nos 3 primeiros segundos** — nasce correndo, primeira transição antes de 30s; o anúncio/clip mostra a linha de manobras atravessando esportes, não só a mudança de cenário. A hipótese deve ser testada, sem alegar exclusividade de mecânicas isoladas.
2. **Feel e justiça** — latência baixa, morte explicável, "de novo" em um toque.
3. **Performance e tamanho** — 60 fps em aparelho médio, app ≤150 MB, abertura ≤5s: cada segundo/MB a mais derruba conversão e retenção.
4. **Primeira sessão perfeita** — sem conta, sem menu longo, sem anúncio; recompensa e motivo de voltar amanhã claros.
5. **Retenção antes de aquisição** — não se compra usuário para jogo que não retém (benchmarks abaixo).
6. **Criativo que para o dedo** — cartoon saturado estilo Hi-Fi Rush + transição impossível (surf→snowboard) é o clip de 15s pronto para TikTok/Reels/anúncio jogável.
7. **Live ops desde cedo** — evento semanal e temporada dão motivo de retorno e de a loja destacar update.

## 3. Benchmarks (régua do soft launch)

Consultados em 29/12/2026; amostras e definições variam entre fontes — comparar sempre com a mesma régua:

| Métrica | Benchmark de mercado | Meta FLOWSTATE (soft launch) |
|---|---|---|
| Retenção D1 | Média de jogos 27% (Adjust, dados 2025); hyper-casual 27% D1 / 8% D7 / 2% D30 (Adjust 2025); top performers ≥40% D1; "publisher-ready" ~40% D1 / ~10% D7 (Voodoo/GameAnalytics, compilação 2026) | **D1 ≥ 38%** p/ escalar; ≥40% excelente; <30% após iterações = pivotar/matar |
| Retenção D7 | Hyper-casual ~8% (Adjust 2025); publisher-ready ~10% | **D7 ≥ 12%** |
| CPI | Casual/hyper-casual: iOS ~US$ 1,41 e Android ~US$ 0,14 em média global (Liftoff/Singular, fev/2024–fev/2025); CPI global de jogos US$ 0,56 (Adjust 2025, +30% a/a); alvo publisher hyper-casual US$ 0,30–0,50 | **Android ≤ US$ 0,50** nos mercados-teste; ≤US$ 0,30 excelente |
| Receita | Subway Surfers: ~80–85% anúncios (fundadores, 2025); ARPDAU hyper-casual típico US$ 0,02–0,05 (compilação consultada) | Rewarded como espinha dorsal; LTV projetado > CPI com margem declarada antes de escalar |
| Sessões | N/D comparável nesta consulta | ≥3 sessões/dia por jogador ativo |

Fontes (consulta 29/12/2026): AppMagic via PocketGamer.biz (23/12/2025) e Mobilegamer.biz (13/01/2026) para downloads 2025 do Subway Surfers; RevenueCat Sub Club (01/10/2025) para receita/downloads acumulados; Adjust Gaming App Insights (dados 2025) para retenção/CPI; Liftoff/Singular Casual Gaming Report (fev/2024–fev/2025) para CPI por plataforma; Sensor Tower State of Gaming (2026) via compilação para hyper-casual 2025. Valores de compilação secundária devem ser reconfirmados na fonte primária antes de decisão de orçamento.

## 4. ASO (App Store / Play Store)

- **Nome:** FLOWSTATE é provisório — validar busca/concorrência de nome e disponibilidade de marca antes do soft launch; considerar subtítulo descritivo ("Parkour Skate Surf Snow") nas lojas, onde o campo permite.
- **Keywords (hipótese a testar):** endless runner, parkour game, skate runner, surf game, snowboard game, corrida infinita, jogo de parkour/skate/surf/snowboard (PT-BR e EN primeiro; ES depois). Volume/dificuldade por keyword: **N/D** — medir com ferramenta de ASO antes de travar.
- **Ícone:** personagem em transição (metade skate/metade prancha) em cor saturada com contorno — legível em 48px; testar 3–4 variantes em A/B de loja.
- **Screenshots/vídeo:** primeira imagem é a transição; vídeo de loja = clip de 15s de gameplay real, sem narração, hook no primeiro segundo.
- **Localização:** PT-BR e EN no soft launch; demais idiomas por dado de CPI/retenção.
- **Avaliações:** pedir review no momento de vitória (recorde/missão), nunca após morte/anúncio; responder avaliação negativa com correção real.

## 5. Criativos e viralidade

- **Clip-mãe de 15s** (entregável do M2): corrida → transição skate→surf → tubo → transição impossível → logo. Vertical 9:16, gameplay real, sem texto explicando.
- Variações por zona e por "quase morri" (near-miss) para TikTok/Reels/Shorts orgânico e anúncio; anúncio jogável curto se o CPI justificar.
- Desafio compartilhável: distância + clip automático da melhor transição da corrida (compartilhar é um toque, marca d'água discreta do jogo).
- Medir criativo por CPI e D1 do cohort que ele traz — clique barato que não retém é prejuízo, não vitória.

## 6. Soft launch: como decide

Mercados-teste de CPI barato e leitura rápida (Brasil + 2–3 países), aquisição pequena e medida, live ops semanal rodando. Decisão registrada com os números da seção 3: bateu a meta → global + escala; perto → itera ASO/criativo/onboarding com orçamento teto; longe → mata ou pivota reaproveitando a base. Nenhuma escala de aquisição antes de D1/D7 provados.

## Atualização — relatório Gemini 29/12/2026

> Fonte: relatório do Gemini entregue pelo Matheus em 29/12/2026 (PDF `Runner_Mobile_Arquitetura_e_GDD.pdf`). Números abaixo são os do relatório, com as fontes que ele cita; onde não há verificação independente nossa, vale como hipótese de planejamento, não fato fechado. Ressalva do próprio relatório: **não há benchmark público recente segmentado para infinite runner (2025–2026)** — metas derivam de percentis globais + modelagem de LTV. N/D para recorte específico do gênero.

- **Posicionamento: hybrid-casual, não hypercasual.** Hybrid-casual foi a vertical casual que expandiu receita de IAP (+20% em 2025, ~+23% no 1S/2026, Sensor Tower via relatório); hypercasual só-ads não paga CPI Tier 1 atual.
- **Metas soft launch (substituem as anteriores): D1 ≥38%, D7 ≥12%, D30 ≥4,0%** (escala/hit: D30 ≥7%; UA pago Tier 1 tende a exigir D7 ~15–18%).
- **ARPDAU combinado alvo: US$ 0,15–0,50** (hybrid-casual maduro, 40–60% IAP); só-ads fica em US$ 0,01–0,08 — insuficiente.
- **CPI:** EUA Q3/2026 (AppsFlyer via relatório) hypercasual US$ 1,55 Android / US$ 1,96 iOS; action US$ 2,60 / US$ 5,06. Brasil: hypercasual US$ 0,14 Android / US$ 0,43 iOS; action ~US$ 0,33 / US$ 1,33. Logo: soft launch onda 1 em Brasil/Filipinas (validação barata), onda 2 Tier 1 (monetização/LTV). Nossa meta CPI Android ≤US$ 0,50 vale para mercados-teste, **não** para Tier 1.
- **LTV modelado (relatório):** curva mediana = 2,19 dias ativos em 90d → LTV90 US$ 0,11 (só-ads) a US$ 0,44 (híbrido forte), não cobre CPI EUA. Meta soft launch = 5,33 dias → LTV90 US$ 1,07–2,40 (ARPDAU US$ 0,20–0,30). Escala só com **LTV90/CPI ≥1,4×** e amostra ≥1.000 instalações/coorte para D7/D30. ~89% da receita de ads dos 60 primeiros dias vem até D7; IAP matura até D30+ (AppsFlyer via relatório).
- **Lições dos líderes:** Subway Surfers — offline, leitura 3 faixas×3 alturas, multiplicador permanente por missões curtas, hoverboard como sumidouro/seguro, marketing criativo orgânico amplificado por mídia paga. Alto's Odyssey — procedural + momentos autorais discretos, bioma muda o vocabulário espacial, 60 fps e offline como produto. Blades of Brim — agência ofensiva + retrato one-handed. Sonic Dash — live-ops semanal disciplinado com equipe enxuta; escala sem meta-economia híbrida = monetização unitária baixa.
- **Subway Surfers City (fev/2026, via relatório):** profundidade vende (US$ 1,9M em 2 meses, >2× o clássico no período), mas ~700 MB, travamentos, intersticial excessivo e passe ~€10 geraram custo reputacional imediato — alerta direto para nosso orçamento de tamanho, performance e preço de passe.
- **Falhas estruturais a evitar:** >60s até jogar/primeira recompensa; GC/FPS instável em Android intermediário; joystick virtual em vez de swipe; dificuldade linear ou com degrau sem respiro; exaustão pós-D7 sem meta/live-ops planejados antes do lançamento; monetização agressiva precoce.
