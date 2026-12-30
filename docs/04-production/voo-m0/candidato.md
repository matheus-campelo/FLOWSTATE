# PR · M0 · O que vale arriscar antes da torre?

**Candidato local de 29/12/2026.** A decisão jogável está na rota padrão, em retrato, com um polegar. O mercado permite fechar uma sequência curta cedo. A parede dá a chance de passar a rival no ar e arriscar o último elo até o pouso. O M0 segue aberto e M1 fica congelado.

## Escopo e histórico

| Referência | O que medir |
|---|---|
| `9ed9c648eeefa7b5beb710349295796e47f24a05` | Base da main, merge do [PR #3](https://github.com/matheus-campelo/FLOWSTATE/pull/3). Conferida pela API e confirmada com fetch quando a rede voltou. |
| `1fd682afbf870c071076f96e9da4d813fe85bfb1` | Etapa A isolada. [Sete contatos, ensaios e matriz](README.md). |
| `ad4a2dc98e893e99e4b4561874a84a99de150e26` | B inicial. Sequências, rival, câmera, movimentos, ajuda, pontuação e QA. |
| `53645fc05b729e00acbb1f2cb65e68a83d6148f4` | Ajustes da primeira revisão. Pouso de destino, tinta, asa, toldo, canos, gesto e contatos visuais. |
| `5505aa7a5eae280476d37913222f716701a6c631` | Candidato avaliado. Ajuste dos dois saltos baixos e de aproximação do poste. |
| `1ff805b3daa23e5631c65878c6bc6c1e4780e9da` | QA final. Aguarda a entrega de cada cancelamento no navegador. Sem alteração de gameplay. |
| `a918893f14adde0ef4c48e590075dff446f71dbe` | Referência remota de M1 intacta. |

Branch `feat/m0-voo-da-arara-manobras` em worktree dedicado. A rota padrão chama `playArara`. O modo de três faixas continua em `?classic=1`. Sem alteração de engine, dependências ou binários. Sem push, publicação de Pages ou merge.

## Para testar no telefone

Abra o HTML independente em retrato, ou a rota padrão servida pelo Vite. Toque em **Correr**. Arraste sem levantar o dedo para combinar direção e ação. Primeiro mantenha o centro. A faixa antes da claraboia aceita ↑17–19,56 m. Depois de 33 m, siga uma das linhas.

- **Rosa.** Procure o meio do toldo, cerca de X = −2,5. Puxe ↓75. O crédito aparece ao sair da cobertura.
- **Turquesa.** Procure a subida à direita, cerca de X = 4. Na asa, puxe ↑81. Na descida, ↓91 prepara o rolamento. Repita sem o último gesto, depois sem o impulso. A marquise deve permitir retomar a corrida.
- **Até o arco.** Volte para X = 1,15 aos 98 m, 3,7 aos 156, −2 aos 194 e 2,8 aos 235. Puxe ↑178 e ↑280. Alterne com a assistência. Em Livre a rival desaparece. Em Duelo a revanche conserva a semente.

As marcas são do replay em ritmo natural. Em outro ritmo, siga a sinalização. O gesto precisa atingir o limiar antes do fim da zona. A 14 m/s a janela de 120 ms é curta para quem começa uma puxada de 200 ms quando aparece “Agora”. É uma limitação a observar no playtest.

## Onde o Flow entra no saldo

`Athlete` mantém um único saldo. A cada elo válido, aumenta o multiplicador e soma o valor base vezes a ordem do elo ao risco. A mesma ocorrência só pode entrar uma vez na volta. A validade é renovada por 5,5 s. A 12 m/s, do contato de 19,56 até 78,125 m são 4,88 s, e até 79,875 m são 5,03 s. Isso permite uma linha contínua sem inserir barra adicional.

| Elo ou situação | Base | Quando confirma | Efeito |
|---|---:|---|---|
| Speed vault | 100 | Mantém em risco | Desvio e apoio assistido são neutros |
| Mercado | 120 | Ao sair limpo | +1,5 m/s por 1,5 s |
| Parede | 100 | Mantém em risco | Uma oportunidade por passagem |
| Voo da Arara | 180 | Pouso na ponte | Com 3 elos, +3,4 m/s por 0,8 s no impulso. Pouso simples dá +2,5 m/s por 1,8 s |
| Rolamento | 90 | No mesmo pouso do voo | Substitui o impulso do pouso por +3 m/s durante 1,8 s |
| Cano | 225 | Saída limpa | +1,5 m/s por 1,5 s |
| Rampa manual | 450 | No destino a partir de 185 ou 292 m, no lado da rampa | +2,5 m/s por 1,8 s |

A linha alta completa confirma 100 + 200 + 540 + 360 = 1.200. A baixa fecha 100 + 240 = 340. Sem vault, parede e voo rendem 100 + 360 = 460. Os impulsos não se somam, prevalece o de maior valor ativo e a velocidade é limitada a 24 m/s. O impulso imediato da saída não credita pontos. Raspão, cancelamento ou quebra descartam apenas o risco. A marquise custa 2 m/s por 1 s. Na pausa, os dois relógios ficam parados. A resposta de câmera de até 50 ms usa o relógio da física.

## Provas de regressão

Os [replays da base](base.json), do [ponto A](A.json) e do [candidato](B.json) incluem intenção, passo, tempo, velocidade, altura, posição, decolagem, pouso, saldo, chegada e margem. A [matriz de rotas](routes.json) inclui a sequência de ações e os eventos de cada execução. Duelo, semente 42, 60 Hz, comando no primeiro passo em que a marca foi atingida. Sem alteração forçada do corpo nos replays. Os testes de contato isolados usam condições iniciais controladas.

| ↑ após o mural | Base · s / Flow | A · s / Flow | Candidato · s / Flow | Margem base → candidato |
|---|---:|---:|---:|---:|
| Nenhum | 22,139 / 1.350 | 22,646 / 450 | 22,646 / 460 | +127 → +126 ms |
| 178 | 22,393 / 900 | 22,393 / 900 | 22,393 / 910 | −127 → +379 ms |
| 280 | 22,393 / 900 | 22,393 / 900 | 22,393 / 910 | −127 → +379 ms |
| 178 e 280 | 22,646 / 450 | 22,139 / 1.350 | 22,139 / 1.360 | −380 → +633 ms |

A sequência comum parte em X = 4 e usa ↑81. A fita da rival passa de 22,265856 s para 22,772148 s com a mesma física dos saltos assistidos e a validação do deslize na saída. O arco interpola o cruzamento. Há empate com comandos equivalentes, derrota neutra assistida e vitória pela parede. O primeiro salto premiado sai aos 178,262 m, 11,850 s e 15,871 m/s, toca o destino aos 191,549 m e passa de 460 para 910. O segundo sai aos 280,066 m, 17,783 s e 16,931 m/s, toca aos 295,945 m e passa a 1.360. ↑174, ↑180 e ↑282 não dão extra. ↑276 continua cedo demais e cai.

| Rota desde a largada | Na torre · s / Flow | No arco · s / Flow |
|---|---:|---:|
| Neutra, com ambas as rampas | 7,472 / 0 | 22,393 / 900 |
| Mercado limpo | 7,323 / 340 | 22,266 / 1.240 |
| Mural sem rolar | 7,213 / 840 | 21,988 / 1.740 |
| Mural com rolagem | 7,199 / 1.200 | 21,937 / 2.100 |
| ↑75 cedo, ↓81 errado, ↑84 tarde ou sem gesto | 7,602 / 0 | 22,503 / 900 |
| ↑77 no buffer | 7,174 / 1.200 | 21,937 / 2.100 |

Nessas rotas, ambos os saltos longos são manuais. O replay mínimo usa X 4, ↑81, X 0 aos 194 e X 2,8 aos 253, sem saltos adicionais. Ainda vence com 22,646 s e 460 Flow. A execução completa ganha 708 ms e 1.640 pontos. Os erros na parede ficam atrás da rival aos 106 m, mas as rampas ainda permitem recuperar a disputa.

Na linha de ↑81 a indicação contextual acontece uma vez, a janela abre em 79,10, o impulso ocorre em 81,20, a ultrapassagem em 86,13 e o pouso no destino em 97,32 m. Um crédito e nenhuma quebra. Repetir ↑81,25 e ↑82 não duplica. Em cada falha há uma indicação, zero impulsos, uma quebra em 83,53, um pouso de recuperação em 89,43 m a −3,10 e zero créditos de voo. O controle normal retorna no apoio. Outros contatos de chão posteriores, por exemplo ao descer da passarela para o centro aos 104,81, não repetem o prêmio.

## Correções após reprodução

- Na base, cinco de sete testes novos falharam. As duas diagonais lentas perdiam o gesto, a borda da barreira matava, a entrada do mural não admitia a correção e a assistência ganhava do salto manual. Os quatro gestos de 80/200 ms agora geram a ação esperada e alvo X 1,846. A borda nominal é −0,40, a tampa termina em −0,38 e o corpo tem raio 0,25. X = −0,32 e X = −0,30 tropeçam, −0,12 passa livre. X 2,95 no mural ainda cai na marquise se não corrigir. Corrigindo após 64,2 alcança o mesmo apoio de 3,05 e 3,15.
- Em B, soltar o dedo após perder o foco podia abrir a tela inicial. O cancelamento do clique de compatibilidade no canvas mantém a pausa. O teste congela os dois atletas em 81,20 m por 180 passos pedidos, conserva 300 em risco e chega a 1.200 após retomar.
- Na primeira revisão, ↑278,4/278,8 sobre a tinta a 12 ou 14 m/s podia provocar queda. A borda da malha passou a acompanhar a janela física com tolerância de 20 μm para Float32. A antecipação curta conserva alcance sem bônus. Mergulhar de volta na própria rampa rendia 450. Agora só o telhado de destino confirma. A asa deixa de indicar acerto no primeiro passo fora da janela e o aviso de resgate expira após a torre.
- A primeira dica de deslize podia chegar cedo demais tanto no toldo como no cano extra das variantes 2 e 3. A indicação agora usa a profundidade da peça, duração, velocidade e dois passos de margem. Postes pedem afastamento. No trajeto baixo, a indicação de salto no vão de 131 m e a repetição após 285 m exigem apoio e alcance para o próximo piso. A regressão das cinco velocidades falhou antes da correção e passou depois. A regra de consequência de um segundo raspão em até três segundos permanece.

## Como reproduzir

No diretório `game/`, com Git LFS materializado, Node 22.23.5, npm 11.6.4 e o lockfile original. Esta sessão usou Windows, Intel Core i5-11400H, Chrome 159.0.8154.113 e SwiftShader. A primeira tentativa de fetch e npm ci falhou por indisponibilidade de rede. A execução final usa npm ci bem-sucedido com Three r188, Vite 7.3.8 e Vitest 4.1.12.

```powershell
$env:CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:M0_REPORT = 'qa-artifacts/final'
$env:VITEST_MAX_WORKERS = '1'
npm ci --no-audit --no-fund
npm run typecheck
npm run lint
npm test -- --run
npm run test:solvability
npm run build
npm run budget
npm run build:standalone
node scripts/visual-qa.mjs
node scripts/visual-qa.mjs --timing
git diff --check
git diff --check 9ed9c64 HEAD
```

O QA usa Chrome via pipe, intercepta os recursos locais de `dist/` e dirige a tela com eventos de toque. A simulação avança até condições com limite de passos. Câmera fixa só muda o observador. A rota sem painel é testada separadamente com toque em Correr e semente livre. Para comparar revisões, compile cada uma em diretório separado com as mesmas versões, use o script de QA do candidato ao lado do respectivo dist e altere M0_REPORT para `qa-artifacts/origin` com `--baseline` ou `qa-artifacts/controle` com `--stage-a`. Para repetir o vermelho na base, acrescente somente `arara-replay.test.ts` de A a uma cópia descartável de 9ed9c64 e rode `npm test -- --run arara-replay`.

Verificação local de 5505aa7 com 162 de 162 testes em 21 arquivos, 13 de 13 na rodada de solvabilidade, typecheck, lint, build e budget concluídos. O Vite alerta sobre o chunk do Three.js acima de 500 kB. O teste neutro chega a 360 passos em 1.000/1.000 sementes com chão em X = 0, vault assistido e passagem interna ao lado do toldo. A primeira volta é fixa. As 10.000 voltas ligam 400 sementes × 25 voltas sem redefinir o corpo, com 16 variantes e ritmos alternados de 12, 14, 19 e 24 m/s. Uma trajetória válida por ligação não cobre toda a superfície de comandos. A falha emite semente, volta, passo, alvo, ação, variante e causa. A série de simulação em lotes de 1, 2, 4 e 7 passos compara o estado físico. A troca Alta → Média → Baixa → Mínima → Alta preservou o estado.

O Git para Windows não pôde iniciar o sh de alguns hooks neste ambiente. Os cinco binários materializados de public/arara tiveram SHA-256 e hashes dos ponteiros conferidos antes de atualizar o índice com o filtro LFS nativo. Nenhum entrou no diff. Os commits existem localmente. Os testes locais não substituem uma execução remota da CI.

## Evidência visual e técnica

O anexo local `Comparativo-M0.html` reúne as capturas e as três artes de referência em uma página autônoma. As pastas de QA ficam fora do Git. No pacote de evidências, preserve os diretórios origin, controle e final. As capturas são do build de produção em 390 × 844, DPR 1 e Alta. Ação com toque, semente 42, Duelo para a linha alta, Livre para mercado e resgate. As imagens fixed-escolha, fixed-mural e fixed-torre usam as mesmas matrizes de câmera relativas à marca. A perseguição é mostrada separadamente. A base recebe os comandos disponíveis antes das manobras. O candidato acrescenta ↑18 e ↓91. A primeira amostra que atinge cada distância pode cair em posições ligeiramente diferentes.

| Cena | Leitura na comparação |
|---|---|
| 37 m | A pintura rosa e turquesa separa as rotas antes da descida. A torre ainda não domina a composição como no conceito. |
| 72–81 m | A rede deixa ver o trem, sobretudo aos 72 m. A ponte aparece antes da ação. A textura da baía pode parecer um piso. O aviso persiste sem áudio e com movimento reduzido. |
| 86–98 m | A câmera dinâmica reúne a rival e o atleta. A ultrapassagem precede o saldo em 11 m. A torre fica parcial no canto esquerdo. |
| Detalhes | A cobertura do cós e a fita articulada são visíveis. Mãos na claraboia aos 20,53 m, extensão ao sair, sola no mural e giro aos 101,21 m foram inspecionados. A aproximação é procedural e pode variar com o ângulo. |

| Versão | Amostras | Chamadas | Triângulos |
|---|---:|---:|---:|
| 9ed9c64 | 19 | 70–114 | 50.852–74.084 |
| 1fd682a | 19 | 64–113 | 50.880–74.084 |
| 5505aa7 | 24 | 69–122 | 42.430–75.776 |

O candidato inclui três detalhes, rolagem e movimento reduzido adicionais. Todas as amostras respeitam os tetos de 150 chamadas e 600 mil triângulos e ficam abaixo de 100 mil. Isso não mede sustentação térmica. O pacote web de produção ocupa 2.049.060 bytes e a cópia HTML autônoma ocupa 2.439.684 bytes. O tamanho do app instalado é N/D. QA de produção sem exceções nem erros de console. Em uma repetição o teste de cancelamento avançou cedo. O script passou a aguardar a entrega de pointercancel ao DOM para cada dedo antes de medir o passo. Na rodada final dois cancelamentos da primeira sequência e um da segunda foram observados. A ação e o alvo lateral voltaram ao neutro. [Dados por ponto de controle](m0-report.json) e [ensaio de tempo](render-timing.json). O ensaio de tempo mede 30 intervalos por qualidade durante a largada, sem capturas. As leituras da simulação congelada não representam FPS.

| Chrome 159 · SwiftShader | FPS médios | p95 em ms | Máximo de chamadas / triângulos |
|---|---:|---:|---:|
| Alta | 1,88 | 575,8 | 120 / 77.012 |
| Média | 2,63 | 437,0 | 118 / 77.010 |
| Baixa | 3,91 | 270,6 | 109 / 63.916 |
| Mínima | 4,44 | 395,5 | 48 / 44.204 |

Nenhum nível atingiu 16,7 ms no renderizador por software. Tempo de abertura observado no Chrome de teste 2.230,6 ms. Heap JS na amostra 19,50 MiB. Esses valores descrevem o navegador de teste, sem extrapolação para aparelhos. No HTML carregado do disco, o replay por toque confirmou 1.200 aos 98,22 m, sem erros.

## Parecer independente e gate

O revisor recebeu instrução, diff, comandos, dados, capturas e [régua do PR #3](../barra-de-qualidade.md). A revisão final avaliou 53645fc e repetiu as trajetórias afetadas em 5505aa7. O revisor fez sondagens de simulação e leu a primeira suíte de 154 testes. A suíte ampliada de 162 e o QA integral do último commit foram executados pela implementação.

| Dimensão | Nota do revisor | Evidência ou limite |
|---|---:|---|
| Gameplay, dinamismo e manobras | 6,1 | A decisão altera o duelo. A cadeia ainda se concentra no início. |
| Identidade, mapa e arte | 5,5 | Linhas, pose e rival legíveis. Profundidade e marcos ainda abaixo dos conceitos. |
| Colisões e controles | 6,3 | Intenção única e resgate comprovados nos ensaios. Limitação dos gestos lentos nas rampas. |
| Engenharia e mobile | 5,2 | Orçamento de desenho observado no desktop. Falta hardware móvel. |

**Parecer do revisor, 5,6/10.** O limite por gargalo é 6,2. O revisor considerou que a cadeia ativa, o efeito no duelo e a câmera reativa superam os casos dos tetos de 3,0, 4,5 e 5,0. Nenhum ponto por CI. A hipótese mecânica foi demonstrada. A meta de 6 e a compreensão espontânea seguem sem comprovação.

- **P0 e P1.** Nenhum remanescente confirmado pelo revisor nos casos examinados. As duas falhas de orientação apontadas na revisão de 53645fc foram reproduzidas, corrigidas e retestadas em 5505aa7.
- **P2 de controle.** `arara-course.ts` e `arara-guidance.ts`. Na primeira exibição de Agora nas duas rampas, 40 px em 80 ms premia, em 200 ms chega após a assistência. Repetido em quatro velocidades. Priorizar um sinal antecipado que dê tempo para a puxada e testar com o relógio de toque e de corrida avançando juntos.
- **P2 visual.** `arara-scene.ts` e `arara-city.ts`. Reenquadrar torre e trem, separar o fundo azul da rede e repetir os três pares fixos sem som e com movimento reduzido.
- **Backlog M0.** Levar a cadeia aos demais 254 m, variar decisões entre voltas e unificar o motor. Não avançar à transição de skate.

**Validação pendente.** Galaxy A54 e iPhone 12 N/D para p95 ≤16,7 ms, custo sustentado ≤11 ms, abertura ≤5 s, app ≤150 MB, memória, alocações nos caminhos quentes e estabilidade térmica. Fazer o ensaio de 15 minutos e, separadamente, 30 minutos no Android. Clipe contínuo em aparelho N/D. Não usar o clipe histórico como prova.

**Teste externo N/D.** Entregar o telefone em retrato a cinco pessoas, uma por vez, sem instruções de gesto. Registrar a primeira ação e direção do olhar nos cinco segundos iniciais, reação à primeira perda e pedido espontâneo de nova partida. Perguntar “O que você escolheu?”, “Quando os pontos ficaram garantidos?” e “O que faria na próxima tentativa?”. Registrar falas literais. Para decidir o gate, exigir ao menos 3/5 entendendo em cinco segundos, considerando a morte justa e querendo repetir, além da leitura de identidade, base unificada, zero P0/P1, quatro notas ≥8, custo em aparelho e aprovação de Matheus.

| Pessoa | Primeiros 5 s | Primeira perda e justiça | Escolha e confirmação | Próxima tentativa e fala |
|---|---|---|---|---|
| 1 | N/D | N/D | N/D | N/D |
| 2 | N/D | N/D | N/D | N/D |
| 3 | N/D | N/D | N/D | N/D |
| 4 | N/D | N/D | N/D | N/D |
| 5 | N/D | N/D | N/D | N/D |
