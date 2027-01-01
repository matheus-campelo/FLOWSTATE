# FLOWSTATE · Voo da Arara

[Abrir a apresentação com o mapa e as três cenas (PDF)](referencias/FLOWSTATE-Voo-da-Arara.pdf) · [Consultar a proposta técnica](../03-architecture/adr/0002-parkour-rotas-e-disputa.md) · [Barra de qualidade](barra-de-qualidade.md)

## Base unificada do M0 em validação · 31/12/2026

O fork legado de três faixas (`?classic=1` / `WorldRenderer` / `GameApp`) foi aposentado; a entrada única (`game/src/main.ts` → `playArara`) roda sobre o motor contínuo unificado (**`AraraCourse` + `AraraRace` + `AraraScene` + `RacePipeline`**), convergindo com os contratos agnósticos de engine (`ComboChain`, `KineticQte`, `FloatingOrigin`, `EventBus`, `DeathCause` PT-BR e bitsets `Uint32Array(4)` de 128 bits).

- **Correções de hitbox e agência:** todas as 7 falhas de colisão foram calibradas para *player-favorable* (`hurdle` recuado `-0,14/-0,12 m`, `tank` circular real com anel externo *soft stumble*, `vault` por toque ou salto em `dz ∈ [-1,65; -0,20] m`, `pipe` com postes laterais sólidos e vão inferior `1,25 m`, `bounce_awning` elástico, entrada contínua no mural `[58, 76]` e saída `[75, 84]` com estêncil alvo, zero sobreposição lateral e deflexão suave); rampas `178,7 m` e `280,8 m` agora exigem salto manual; detector `AraraInput` sem wipe de 105 ms.
- **Playground cinético, QTE não-letal & HUD HQ:** cadeia aberta de combos (`Speed Vault`, `Wall-Run`, `Wall-Kick`, `Giro 360°`, `Toldo Elástico`, `Corrimão`, `Tirolesa`, `Dive Slide`, `ON BEAT +25%`, multiplicador `D → S+` `1×–8×`) com *cash-in* no pouso limpo e quebra apenas de `pendingFlow` no tropeço; QTEs cinéticos não-letais (`train_pass`, `mural_exit`, `abyss_leap`, `shortcut_overtake`) com `timeScale` aplicado em `Athlete.step()` e arco regressivo no HUD; resumo com recorde anterior, dica pela causa da queda e opção de animação em quadros. A meta de repetir em menos de 1 s depende de medição em aparelho.
- **Cenário vivo, abismo & VFX zero-GC:** abismo central aberto (`ABYSS_LEFT = 0,5`, `ABYSS_RIGHT = 2,2`) revelando viaduto e trem abaixo, densidade interativa `≤ 25 m`, `64` pistas procedurais pós-volta 0, rival persistente > `378 m`, revoada de araras (`1 DC`), bondinho (`1 DC`), varais (`1 DC`), speed-lines (`1 DC`), rastro de tinta (`1 DC`), toldos elásticos (`1 DC`), coletáveis instanciados (`2 DC`), e correção da alça/cintura no `AraraAthlete` (`<= 8.000` tris).

### Leitura da corrida

O alto da tela separa o total de Flow e as fichas do valor pendente. A faixa amarela de manobra só aparece durante a sequência e informa classificação, multiplicador, último elo e base a confirmar. No pouso o valor multiplicado ganha um selo turquesa. O arco de ação e a dica de rota ocupam o mesmo lugar perto do polegar em momentos diferentes. O [aviso também recebe gestos](m0-intencao.md).

A [indicação contextual](../../game/src/ui/parkour-cues.ts) oferece o primeiro toque na claraboia, destaca a oportunidade nos últimos 6,5 m e aponta a bifurcação. Mais adiante consulta o piso da ponte e os obstáculos na linha do atleta. Os testes cobrem o percurso de abertura e os 64 membros distintos do conjunto procedural. O M0b não mostra essas dicas textuais.

### Janela da claraboia · 01/01/2027

O pedido “TOQUE!” considera a velocidade e os passos inteiros disponíveis no buffer de 170 ms. Uma claraboia já atravessada deixa de oferecer a ação. Antes do ajuste, 15 de 28 passos que exibiam a indicação a 14 m/s aceitavam o toque. Após o ajuste, os [replays de cada passo](../../game/src/ui/parkour-cues.test.ts) confirmaram 15/15, 14/14, 12/12 e 12/12 a 14, 16, 20 e 24 m/s, respectivamente. O ensaio considera o toque reconhecido naquele passo, com o atleta alinhado. O tempo de reação de pessoas reais continua em aberto.

### Resultado e repetição

O botão **De novo** volta direto para a mesma largada sem recarregar a cena. A comparação usa a distância inteira e o recorde existente antes da partida. Um empate é mostrado como empate. A primeira tentativa não exibe um recorde anterior fictício. A pausa não grava recorde e a tela do [M0b](m0b.md) mostra o tempo do trecho no lugar da comparação. O maior combo conta apenas os elos de uma sequência confirmada. Um tropeço não infla esse número.

O [estado local](../../game/src/ui/run-session.ts) conserva o recorde em `arara.best` e os ajustes de qualidade, som, vibração, animação e redução de movimento em `arara.settings.v1`. Se o navegador bloquear a gravação, a sessão continua em memória. A redução de movimento segue o sistema até a primeira escolha manual. O HUD e os painéis usam o desenho da capa e vetores do projeto.

Para verificar, gerar o build e rodar `node game/scripts/visual-qa.mjs --native-gl --layouts` na raiz. O [roteiro](../../game/scripts/layout-qa.mjs) faz toques pelo Chromium, recarrega os ajustes e confere a pausa, a morte por queda, o recorde, o empate e o reinício. Usa oito tamanhos de 320 × 568 a 1280 × 720, incluindo tablet e paisagem. O passo fixo confirma movimento após o reinício, sem transformar o tempo do computador em medida de latência móvel.

### Ligações e contatos verificados em 31/12/2026

[Replays de contato](../../game/src/modes/parkour/arara-surface.test.ts) cobrem a direção mantida, salto antecipado, toque no alvo do mural, saída sem reencaixe e um giro por salto. A aterrissagem resolve primeiro a superfície. Corrimão, toldo ou rolamento preservam a sequência até o próximo apoio limpo. O aviso do mercado distingue o caminho sob o toldo e a linha livre. O tanque registra a menor folga da passagem antes de conceder o raspão.

[Ensaios da lona](../../game/src/render/arara-roofs.test.ts) verificam repouso, compressão, retorno e correspondência com o metro absoluto do contato mesmo nas voltas procedurais. São testes locais de simulação. A aceitação do gesto pelo jogador continua pendente.

### Enquadramento, arte e gesto em 31/12/2026

A câmera usa o campo de visão e a proporção real da área de jogo para limitar o corte do atleta no salto, no mural e na rede. A inclinação acompanha as curvas e a tinta aparece nas bordas dos pés só com impulso ou sequência. O cenário aproxima a torre, a baía e o trem da vista do corredor. As penas no piso, as jardineiras, os cachos de flores, as fichas e o equipamento do atleta são geometria procedural. A animação segue a fase de contato e recuperação da passada. Giro e rolamento usam o tempo desde o gesto.

- O centro da ponte curta determina qual das duas lajes existe. A borda esquerda de **ambas** era negativa. Isso exibia piso inexistente entre 131 e 136 m. A arte de entrada acompanha a peça de colisão nas variantes e as rampas conservam as setas inclinadas.
- No ensaio de 31/12 com Chromium no Windows, o atleta soma 7.152 triângulos com contorno e 15 chamadas de desenho. O pico nas capturas 08–24 foi de 78.144 triângulos e 92 chamadas. O ensaio de tempo separado em alta retornou p95 de 14,0 ms em 30 quadros da partida. O valor é de desktop, sem validade para o gate em aparelho.
- Para repetir as poses, usar `node game/scripts/visual-qa.mjs` após o build. As capturas 02–04 agora avançam 38, 20, 10 e 8 passos entre os comandos, sem depender da taxa de quadros. A 06 usa a posição fixa após 8 passos. A 07 é uma simulação do pôster. Usar `--native-gl --timing` separadamente para o tempo do navegador. `FLOWSTATE_QA_BUILD` e `FLOWSTATE_QA_OUTPUT` permitem apontar para uma compilação de referência e sua pasta de evidências, relativas a `game/`.

### Apoios e saídas · 31/12/2026

Na claraboia, a mão de dentro busca o vidro pelo centro do obstáculo. No corrimão, os dois pés se alinham à barra. Na tirolesa, os braços seguram o cabo e os joelhos recolhem. O contato considera a inclinação da pista. A câmera desvia do poste da tirolesa e baixa para passar sob a cobertura do mercado. Em movimento reduzido esses deslocamentos extras ficam desligados.

As saídas permitem escolher entre ganhar altura com o salto e descer com um rolamento. A saída automática agora usa o metro final do trilho inclusive ao acelerar ou entrar tarde. Um gesto para baixo antes do encaixe não dispara o rolamento ao fim da barra.

- Os [testes de pose](../../game/src/character/arara-athlete.test.ts) medem a geometria dos dois atletas, com e sem animação em degraus. O limite de penetração no piso é de 1,8 cm. O limite para o topo do corpo no deslize é de 1,22 m. Os testes de apoio usam pontos locais de sola e mão. Não medem o contorno expandido no shader.
- Depois do build, `node game/scripts/visual-qa.mjs --native-gl --moves` percorre uma linha contínua com toque, sem teleporte. Grava em `game/qa-artifacts/moves/` o ponto de vista do jogador e o perfil de inspeção na claraboia (21,07 m), no corrimão (36 m), no mercado (79,7 m) e na tirolesa (96 m). Referência de comparação em `35e35f9`. A câmera de perfil é exclusiva do ensaio.

### Métricas históricas verificadas em proxy headless (31/12/2026)

| Verificação | Resultado medido | Orçamento / Contrato |
|---|---|---|
| `typecheck` + `lint` + `vitest` + `test:solvability` | 17 arquivos / 110 testes + 10.000 voltas contínuas + 10.000 chunks | `0` erros |
| `vite build` + `verify-bundle-budget.mjs` | **1,866 MB** (11 arquivos) | `<= 100 MB` alvo |
| `visual-qa.mjs` (SwiftShader `390×844`) | **58–92 DC** (81 DC steady), **42.612–56.592 tris**, cold start **~1,6–2,9 s**, `0` erros | `<= 150 DC`, `<= 100.000 tris`, `<= 5 s` |
| `visual-qa.mjs --timing --native-gl` (GPU desktop proxy) | `high`: **98,3–108,1 fps**, **14,0–21,1 ms p95** (vs `27,8 ms` antes), **94 DC**, **56.886 tris** (`medium` `13,9 ms`, `low` `7,1 ms`, `minimal` `7,1 ms`) | `<= 16,7 ms p95`, `<= 150 DC` |

> **Gate físico pendente (`PENDING PHYSICAL DEVICE`):** conforme `barra-de-qualidade.md` regra 4, resultados de SwiftShader e GPU desktop `--native-gl` são diagnósticos proxy e **não** comprovam 60 FPS reais em celular. Permanecem explicitamente pendentes antes de abrir o M1: medição em **Galaxy A54 / iPhone 12** reais (`p95 <= 16,7 ms`, soak térmico 15–30 min) e rodada com **5 jogadores humanos** (`>= 3/5` entendem em 5 s, morte justa e pedido de "de novo").

## Versão anterior de 29/12/2026 (referência histórica)

[Decisões de iluminação](../03-architecture/adr/0003-iluminacao-pbr.md) · [Tela inicial](referencias/ui_abertura.png) · [Pista clássica com PBR](referencias/env_classico-pbr.png) · [Vídeo com a iluminação anterior](referencias/voo-da-arara.mp4)

### Comparação da iluminação

Capturas reais com Chromium em 390 × 844, semente 42 e qualidade Alta. Cada par usa a mesma câmera e o mesmo ponto da simulação. As primeiras três colunas mostram o jogo na câmera de perseguição. A última aproxima a câmera para inspecionar o tecido, os fones e a mochila.

| Renderizador | Duelo | Mural | Mercado | Detalhe |
| --- | --- | --- | --- | --- |
| Anterior | <img src="referencias/env_duelo.png" width="180" alt="Largada anterior"> | <img src="referencias/env_mural-jogavel.png" width="180" alt="Parede anterior"> | <img src="referencias/env_mercado-jogavel.png" width="180" alt="Mercado anterior"> | <img src="referencias/char_atleta.png" width="180" alt="Atleta anterior"> |
| PBR | <img src="referencias/env_duelo-pbr.png" width="180" alt="Sombras dos corredores na largada"> | <img src="referencias/env_mural-pbr.png" width="180" alt="Sombra do atleta na parede da arara"> | <img src="referencias/env_mercado-pbr.png" width="180" alt="Deslize sob o toldo"> | <img src="referencias/char_atleta-pbr.png" width="180" alt="Fones e mochila do atleta em contraluz"> |

A pista clássica, o duelo e a corrida livre compartilham a luz ambiente, a resposta dos materiais e a sombra da luz principal. Em **Ajustes → Qualidade** é possível escolher Automática, Alta, Média ou Baixa. O [vídeo anterior](referencias/voo-da-arara.mp4) mostra a sequência de manobras com a iluminação original. A reprodução usa uma imagem a cada três passos fixos de 1/60 s. Os 20 quadros por segundo do arquivo são a taxa de reprodução.

**Para jogar**, escolha Duelo ou Livre e toque em Correr. Arraste na horizontal. Puxe para cima ou para baixo sem levantar o dedo. A primeira volta é fixa. Depois do arco, a pista infinita reaproveita o bairro em 15 variações. As posições da rival resultam de comandos programados, gravados e repetidos na física local. Revanche conserva a semente. O modo de três faixas permanece em Ajustes.

O recorte atual cobre parkour. A rival larga no mesmo telhado. A passagem do trem é visível pela rede de proteção. A disputa termina no primeiro arco e o recorde local registra a maior distância. A abertura coreografada da varanda, a classificação de novas voltas e as transições de esporte continuam como ideias de produção.

### Verificação reproduzível

Em `game/`, executar `npm run test:solvability`, `npm run build`, `npm run budget` e `CHROME_PATH=/usr/bin/chromium node scripts/visual-qa.mjs`. Os registros do último comando ficam em `game/qa-artifacts/m0-report.json`.

- O [teste de física](../../game/src/modes/parkour/arara-race.test.ts) confirmou 1.000 de 1.000 largadas neutras seguras até 6 s e 10.000 voltas completas em 400 sementes, 25 voltas por semente, com ritmos de 12, 14, 19 e 24 m/s. O teste mede a existência de uma trajetória executável. Não estima a dificuldade para pessoas.
- A simulação do duelo registrou 22,139 s pela parede contra 22,266 s da rival. Na linha neutra, o mesmo atleta fez 22,393 s. A diferença muda de sinal. Repetir os comandos da rival produz empate.
- O [teste no navegador](../../game/scripts/visual-qa.mjs) usou eventos de toque para dirigir e saltar no mesmo gesto, atravessar o mercado no modo Livre, passar pelo arco e continuar. Verificou pausa, revanche, câmera na marquise e troca de qualidade com a simulação congelada. As 15 capturas saíram sem erros no console. O pacote de produção ocupou 2.037.431 bytes.
- Nos oito pontos de controle do duelo e do modo Livre, o renderizador anterior usava 46 a 78 chamadas e 71.148 a 89.318 triângulos. Com o PBR, a sombra e a composição, o total passou para 68 a 113 chamadas e 52.496 a 74.084 triângulos. Na largada clássica, a medição do nível Alto registrou 139 chamadas e 9.912 triângulos.
- Na troca de Alta para Média, Baixa, Mínima e Alta novamente, o mapa de sombra passou por 1024, 768, 512, zero e 1024 pixels de lado. O contador do Three.js voltou às 15 texturas iniciais. O estado comparado incluiu posição, locomoção, velocidade, pontuação, distância da rival e resultado.
- A composição HDR usou MSAA 4×. Em testes adicionais com capacidades WebGL simuladas, a ausência de MSAA em RGBA16F ativou SMAA. Sem extensões de cor flutuante, a cena usou o caminho direto e a luz hemisférica reforçada. O HTML gerado por `npm run build:standalone` carregou os dois modos e os recursos embutidos sem buscar arquivos externos.

### Desempenho medido em 29/12/2026

O Chromium desta máquina usa SwiftShader em quatro núcleos de CPU. Na execução com capturas em qualidade Alta, o relatório marcou **0,92 FPS em média e 2.199,9 ms no p95**, ante 4,54 FPS e 466,6 ms da iluminação anterior no mesmo tipo de teste. O carregamento inicial das texturas e da sonda terminou em 3,10 s. O critério de aprovação da regressão visual cobre os orçamentos de desenho, os comandos e os erros de execução. **Os 60 FPS continuam sem validação em GPU.**

Para isolar o custo do desenho, executar `CHROME_PATH=/usr/bin/chromium node scripts/visual-qa.mjs --timing` em `game/`. A execução reinicia a mesma largada por nível, avança um passo fixo por quadro até 9,1 m, descarta o aquecimento e mede 30 intervalos entre quadros sem capturas. O arquivo `qa-artifacts/render-timing.json` registra o p95 e compara cada nível com 16,7 ms. A opção `--native-gl` permite que o navegador escolha o backend gráfico.

Amostra isolada da largada em SwiftShader, novamente com 390 × 844 pixels e DPR 1. A média de FPS usa os intervalos reais. Os picos de chamadas e triângulos se referem aos 39 quadros desenhados por nível.

| Qualidade | FPS médios | p95 (ms) | Máximo de chamadas | Máximo de triângulos |
| --- | ---: | ---: | ---: | ---: |
| Alta | 0,75 | 2.866,5 | 114 | 75.320 |
| Média | 1,05 | 1.899,9 | 112 | 75.318 |
| Baixa | 1,55 | 1.466,6 | 103 | 62.864 |
| Mínima | 2,15 | 1.050,0 | 46 | 43.408 |

Continuam pendentes a medição de fluidez, memória e temperatura no Galaxy A54 e no iPhone 12, a avaliação de cinco jogadores e a revisão visual independente.

## Direção de produto

**Proposta de refatoração do M0 · 29/12/2026 · Parkour jogável em retrato.** O feedback do Matheus pede mais liberdade, radicalidade e vida na cidade já no protótipo. A imagem da arara foi bem recebida. O duelo e as regras abaixo são hipóteses para jogar e comparar.

> Você e uma rival disparam pelos telhados. Ela mergulha pelo mercado. Você sobe na parede da arara, ouve o trem cruzar lá embaixo e escolhe quando se lançar de volta. Por um segundo, os dois ficam no ar, lado a lado. Você cai na frente dela. A rua que desce até o mar já está à vista.

| Protótipo anterior · captura real | Direção proposta · arte conceitual |
| --- | --- |
| <img src="referencias/env_parkour-m0.png" width="280" alt="Corredor central, linhas de trânsito e prédios azuis sem janelas"> | <img src="referencias/env_voo-da-arara.png" width="280" alt="Mercado à esquerda, mural à direita, trem abaixo e caixa d’água indicando o reencontro"> |

## Uma prova, quatro esportes

Minha recomendação é testar **uma corrida arcade multiesportiva**. Como num triatlo, o mesmo atleta atravessa todas as etapas numa única prova. Aqui são quatro. Você leva a posição e o embalo de um esporte para o outro. A graça de uma boa transição é poder ultrapassar alguém bem ali.

| Trecho da futura volta | O que o jogador decide | Como a posição pode mudar |
| --- | --- | --- |
| Parkour nos telhados | Cortar pelo mercado ou subir pelo mural | Um salto bem lançado deixa o atleta na frente na entrada da ladeira |
| Skate até o píer | Soltar o corrimão cedo para cortar a curva ou estender o grind | A saída define com quanta velocidade se chega ao salto do píer |
| Surf na baía | Subir até a crista ou atravessar o tubo | Sair da onda com velocidade permite alcançar quem abriu distância |
| Snowboard na serra | Fazer a curva por dentro ou lançar pela cornija | A descida termina no arco da cidade e fecha a volta |

**Competição e corrida infinita cabem na mesma pista.** A primeira passagem pelo arco fecha uma prova e registra o vencedor. O jogador cruza em movimento e já entra na volta seguinte, com um novo percurso e um novo placar. Distância e sequência de vitórias são recordes separados. Chegar em segundo mantém a corrida viva. Queda fatal encerra a tentativa. A meta futura de uma volta é 2–4 minutos, sujeita a teste.

**O M0 testa essa promessa em miniatura.** Uma rival local, uma prova de parkour de 360 m, duas decisões e um arco de chegada. Depois do arco, a corrida infinita de parkour continua. Um toque em “Revanche” na pausa ou no resultado repete o mesmo percurso e a mesma rival. A ladeira ao fundo antecipa o skate do M1. A partida começa direto no controle.

## O primeiro trecho que vale construir

O percurso de teste é fixo. As distâncias são propostas de projeto. A cidade responde à passagem dos atletas, para que a cena funcione mesmo quando alguém chega antes do previsto.

| Distância | O que acontece com o polegar | O que acontece no mundo |
| --- | --- | --- |
| 0–35 m | Deslize de leve para passar à esquerda ou à direita de uma claraboia baixa. Em linha reta, apoie a mão nela e passe por cima automaticamente. | A rival salta de uma varanda para o telhado ao lado. A roupa no varal abre uma fresta para a baía nos primeiros dois segundos. |
| 35–60 m | Escolha a entrada. O piso central continua para o mercado. Um puxão à direita alinha o corpo com a rampa do mural. | A rival aponta o caminho baixo. As penas da arara seguem a curva da parede. A caixa d’água marca o destino comum. |
| 60–100 m | Passe sob os toldos ou encoste no mural, corra na parede e salte para a cobertura. Um erro de entrada ainda cai na marquise. | O trem cruza o vão. No alto, vento e sol. Embaixo, a sombra dos toldos corta o chão e os passos ecoam. As rotas se enxergam por entre as colunas. |
| 100–155 m | Pouse e veja quem saiu na frente. Há espaço para corrigir a trajetória. | A câmera abre no reencontro. A torcida acompanha quem passa primeiro. A ultrapassagem acontece no campo de visão do jogador. |
| 155–255 m | Na curva dos reservatórios, corte por dentro com um slide sob os canos ou contorne por fora e salte de uma cobertura inclinada. | O trem reaparece ao longe. A rival agora pode tomar a linha alta. Quem perdeu a primeira disputa ainda tem uma oportunidade real. |
| 255–360 m | Use o embalo acumulado para atacar a última sequência de telhados. Escolha um salto longo opcional ou dois apoios curtos. | O arco recorta o mar. A diferença na chegada aparece por um instante. A corrida segue entre bandeirolas, com a orla abaixo. |

**Ajuste essencial sobre o desenho.** Na versão jogável, a laje do mercado avança sob o centro da bifurcação. O vão fica deslocado para o lado da parede. Quem larga o dedo continua em segurança na abertura. A primeira vez que o atleta vê a cidade deve dar vontade de olhar para os lados.

## Como fazer o jogador sentir que pilotou

### Um polegar, liberdade de escolher o ponto de pouso

- **Arraste relativo.** O dedo pode começar em qualquer lugar. Arrastar 25% da largura da tela pede cerca de 3 m de deslocamento. A velocidade lateral tem limite e frenagem rápida. Soltar freia no ponto atual. Um novo toque retoma dali. Testar numa laje de 10–12 m com bordas visíveis.
- **Curva e salto no mesmo gesto.** Durante o arraste, uma puxada vertical curta dispara salto ou slide. Medir a vertical a partir da trajetória recente do dedo. Preservar o componente horizontal e rearmar a vertical só depois de estabilizar. No ar, testar metade da autoridade lateral do chão. Para baixo no ar acelera a queda.
- **Parede.** Conduzir para a faixa de tinta junto à rampa inicia o contato. Manter pressão na direção da parede sustenta a corrida até o fim do trecho útil. Puxar para cima lança o corpo para fora. A saída automática leva à marquise mais lenta. A ação bem cronometrada alcança o telhado alto. Ajudar no contato próximo, sem puxar quem passava ao lado.
- **Permissão para aprender.** Preservar os 100 ms de tolerância após a borda e os 170 ms de antecipação do perfil atual. Na primeira bifurcação, perder a manobra custa posição. Depois, abismos com fundo visível, borda quebrada e aterrissagem à vista admitem queda fatal. Raspões têm resposta física e sonora distinta.

### O que decide a vitória

O avanço permanece automático. No experimento, **Flow vira velocidade que o jogador percebe na disputa**. Usar a mesma curva de ritmo para os dois atletas e testar estes valores iniciais, respeitando o teto atual de 24 m/s.

| Ação | Consequência proposta |
| --- | --- |
| Mercado, trajetória limpa | Mantém o ritmo. Um slide opcional rente ao toldo dá +1,5 m/s por 1,5 s |
| Mural, saída e pouso limpos | +2,5 m/s por 1,8 s. A 14 m/s, os 4,5 m extras valem quase um terço de segundo |
| Saída atrasada com recuperação na marquise | −2 m/s por 1 s, sem perder o controle |
| Pouso na segunda escolha | Outra chance de ganhar embalo. Vale o melhor bônus ativo, sem somar picos |

Exemplo para calibrar a disputa em baixa velocidade, com bônus totalmente aproveitados. Se a rival entra 1,5 m à frente e faz o slide perfeito, o mural bem executado deixa o jogador 0,75 m adiante. Uma saída ruim põe a rival 5,75 m à frente. Ajustar a segunda escolha para que ainda dê para reagir. O placar usa a chegada real. Pontos de estilo ficam como desempate pessoal de recordes.

Usar uma corrida gravada, local e reproduzível para a rival. Ela tem roupa ameixa e lima, tranças que desenham os giros e uma tendência reconhecível a cortar por baixo. Ela usa as mesmas regras, não bloqueia o corpo do jogador e pode perder. Quando os dois se sobrepõem, reduzir a opacidade dela. Ao sair da tela, um pequeno marcador indica a diferença. Mostrar posição, aproximação da chegada e pausa durante a disputa. Guardar moedas, recordes e análise de tempo para o resultado.

**Teste decisivo.** Repetir o mesmo percurso com a mesma rival, trocar apenas a saída da parede e conseguir inverter o vencedor. Se a câmera esconder esse ganho ou o jogador não souber por que venceu, refazer o reencontro.

## Como dar vida à cidade já no M0

A referência de *Asphalt Legends* e dos clássicos da Gameloft entra na encenação. Primeiro você vê algo incrível acontecendo adiante. Em seguida percebe que consegue participar. Por fim, reconhece na posição da rival o efeito da sua manobra.

| 1 · Escolher | 2 · Arriscar | 3 · Disputar |
| --- | --- | --- |
| ![A bifurcação ao sol](referencias/env_voo-da-arara.png) | ![A corrida na parede acima do trem](referencias/env_parede-da-arara.png) | ![Os dois atletas disputam a cobertura](referencias/env_reencontro.png) |
| Enxergar as duas linhas | Enxergar o pouso antes de sair | Enxergar quem ganhou terreno |

As três artes são estudos de composição. Na câmera jogável, recuar até o atleta ocupar aproximadamente um quarto da altura da tela e manter a rival visível no caminho baixo. A caixa d’água fica ao lado da passagem. Reservar contraste máximo para o que o polegar precisa decidir.

1. **O lugar.** Uma cidade costeira brasileira fictícia, construída de cima para baixo até o mar. A caixa d’água cresce, projeta sombra e passa sobre o jogador. O bonde distante anda devagar. Os pilares próximos passam rápido. A diferença de movimento dá escala ao salto. Testar se é possível apontar o destino numa captura sem moedas.
2. **A luz.** Sol lateral, concreto quente e sombra índigo em duas ou três bandas. O laranja pertence ao protagonista. O perigo combina hachura e silhueta quebrada. Turquesa e penas indicam superfície de impulso. Fundo com menos contraste, contorno seletivo e detalhes agrupados. A passagem da sombra do mercado para a luz da baía revela a rival.
3. **O corpo.** Refazer a silhueta em corrida com tronco inclinado, joelhos separados, cotovelos vivos, cabelo e barra da jaqueta em atraso. Na parede, apoiar o tênis na tinta, projetar o quadril para fora e olhar o pouso. Na saída, a asa pintada se alinha por um instante com as costas. Na aterrissagem, comprimir joelhos e soltar a primeira passada forte. Conferir contato em câmera lenta.
4. **A câmera.** Aproximar na reta, antecipar a bifurcação e deslocar o enquadramento para dentro da curva. Na parede, colocar o atleta no terço externo para mostrar o vazio e a saída. Manter o horizonte estável. Amortecer o pouso e abrir no duelo. Sem cortes automáticos nem perda de comando. Com movimento reduzido, desligar inclinação, tremor e pulsos de FOV.
5. **A vida nas bordas.** Uma pessoa puxa um toldo quando os atletas chegam. Quem está na varanda vira a cabeça na ordem de passagem. Uma só composição de trem cruza sob as duas linhas. A buzina distante vem antes da bifurcação, o ruído metálico se desloca sob os pés e a torcida sobe na ultrapassagem. Aterrissagem dá um pulso tátil curto. Com o som desligado, sombra, postura e reação da torcida contam a mesma história.

**Riqueza com custo controlado.** Construir primeiro uma fachada de mercado, uma parede pintada e a cobertura da torre em qualidade final. Recombinar módulos de varanda, janela, toldo e vegetação em conjuntos coerentes. Usar cores de vértice, sombras pintadas, atlas e instâncias. Preset baixo reduz público distante, partículas e camadas de fundo. Manter rival, trem, marcas de apoio e leitura das duas rotas em todos os presets.

## Ordem de execução

A [ADR proposta](../03-architecture/adr/0002-parkour-rotas-e-disputa.md) detalha a mudança de física, geração e validação. Fazer uma entrega por vez. Cada etapa precisa ser jogável no celular.

| Entrega | O que colocar na mão de quem testa | Quando avançar |
| --- | --- | --- |
| 1 · Direção | Laje inicial com claraboia, câmera próxima e pousos em posições livres. Alternar com a versão de três faixas | Dirigir e saltar no mesmo toque, corrigir no ar e soltar sem voltar ao centro. Primeiros 6 s seguros em linha reta |
| 2 · Voo da Arara | Primeiros 155 m com as duas rotas, embalo, rival gravada, mural, trem, animação, áudio e luz no padrão visual pretendido | Um vídeo de 10 s em aparelho mostra escolha, contato e reencontro. Dá para ganhar e perder a posição. Matheus avalia a cena em movimento antes de multiplicar os módulos |
| 3 · Revanche | Fechar os 360 m, segunda disputa, chegada e continuação infinita. Permitir repetir o duelo e desligar a rival para comparação | Resultado reproduzível, recuperação possível, sem travar ao cruzar o arco. O corredor conserva posição lateral na saída |
| 4 · Variação | Depois de validar o duelo, alternar módulos compatíveis por semente. Preservar a primeira vista da baía e variar qual oportunidade vem depois | Simulador reproduz rotas viáveis, capturas mostram identidade e o orçamento fecha em aparelho real |

Se houver pressão de escopo, cortar primeiro variações de fachada e percursos extras. Preservar a bifurcação completa, a rival visível e o impacto de uma ultrapassagem. A segunda modalidade aguarda o [gate do M0](../../ROADMAP.md).

## Como decidir se ficou divertido

**Rodada 1, com cinco pessoas de fora.** Entregar a nova abertura sem instrução. Observar os primeiros cinco segundos e a primeira repetição espontânea, antes de fazer perguntas. Em seguida, oferecer a mesma pista com e sem rival, alternando a ordem entre os participantes. Manter arte, câmera e física iguais. Por fim, deixar a pessoa escolher livremente qual repetir.

| Pergunta depois da partida | Evidência para a decisão |
| --- | --- |
| “Por onde você queria passar?” | Registrar intenção, caminho realizado e gestos involuntários. Se a pessoa quis ir ao mural e foi ao mercado, revisar controle e enquadramento |
| “Em que momento você ganhou ou perdeu terreno?” | Se a resposta for um número no HUD, tornar a diferença espacial mais visível |
| “O que você tentaria agora?” | Observar se troca de caminho, tenta melhorar a saída, pede revanche ou encerra. Registrar as palavras dela |
| “Que lugar ficou na memória?” | Verificar se reconhece a cidade e a manobra em um vídeo sem som e numa miniatura. Pedir revisão visual independente |

**Regra proposta para a competição.** Se pelo menos 3 de 5 escolherem repetir o duelo e explicarem uma mudança de posição, aprofundar a disputa. Se preferirem explorar, manter a corrida livre como entrada e oferecer o duelo como opção. Se ninguém descobrir a linha alta, corrigir a aproximação antes de avaliar o interesse por ela. A amostra orienta o próximo ajuste e não estima retenção.

**Gate original do M0.** Pelo menos 3 das mesmas 5 pessoas entendem em 5 s, acham a morte justa e pedem outra corrida. Medir no Galaxy A54 e no iPhone 12, com vídeo, frame p95 ≤16,7 ms, até 150 draw calls e abertura ≤5 s. Seguir o [contrato térmico e de memória](../03-architecture/mobile-performance.md), incluindo 30 min no Android intermediário. Após duas iterações sem fechar, aplicar a revisão prevista no roadmap. Registrar separadamente problemas de design e de desempenho.

**Ficha por partida** · aparelho, versão, semente, rival ligada/desligada, rota pretendida e executada, primeiro gesto, diferença na torre e no arco, motivo da queda, repetição espontânea e frase do jogador. O primeiro sinal de sucesso é ouvir algo como “quero tentar por cima agora”. Posição na loja é uma meta posterior, avaliada com [retenção e aquisição reais](mercado-aso.md).
