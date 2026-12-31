# M0b · trecho de 278 m

**Para quem observa o teste.** Não mostrar este documento, o vídeo ou a sequência de gestos antes da primeira partida. Entregar o aparelho na capa e observar. A autorização de Matheus em 31/12/2026 vale para este experimento isolado do [M0](../../ROADMAP.md), depois da [calibração dos controles](m0-intencao.md). Validação física e percepção humana continuam em aberto.

## Como abrir

- No servidor local do jogo, acrescentar `?m0b=1` ao endereço. Sem esse parâmetro a corrida padrão continua disponível.
- Na raiz, executar `npm --prefix game run build:standalone -- --m0b` e abrir `game/qa-artifacts/FLOWSTATE-M0b.html` em um navegador com WebGL 2. O arquivo tem os recursos incorporados. A geração sem `--m0b` produz a corrida padrão.
- Para repetir a prova de integração, gerar o build com `npm --prefix game run build` e rodar `node game/scripts/visual-qa.mjs --native-gl --m0b`. A variável `FLOWSTATE_QA_HTML=qa-artifacts/FLOWSTATE-M0b.html` troca o servidor pelo arquivo local no mesmo teste. As imagens e o relatório ficam em `game/qa-artifacts/m0b/`.

## O que vale observar

O atleta corre pelo mercado ou pelo mural. A claraboia à direita antes da última rampa permite ganhar velocidade com um toque. A saída da rampa pede um salto ativo e a prancha encontra os pés no ar. O chão marcado em turquesa indica onde pousar. O corrimão e a seta ganham dourado enquanto há impulso para alcançá-lo. O jogador decide se tenta o ollie, se salta do grind ou se segue pela passagem baixa.

- Em [M0bLine](../../game/src/modes/parkour/m0b-line.ts), o skate entra aos 179 m. O mesmo corpo conserva a pontuação, a velocidade e a sequência. A linha alta pede saída na rampa direita a partir de 174,5 m e pouso de 188 a 199 m, a até 1,62 m do centro da marca, com Flow em aberto e velocidade de pelo menos 16 m/s.
- O pouso limpo acrescenta um elo. Até 212 m, o ollie usa o impulso restante. O contato depende de altura, direção de queda e alinhamento lateral com um único trilho de 1,74 m, entre 212 e 244 m. O teste na mesma posição de 201 m alcança o trilho com o impulso da claraboia e cai antes dele sem esse ganho. Deixar passar a oportunidade confirma a sequência no chão.
- Pela linha baixa dá para executar ollies e chegar. Errar a marca perde o valor em aberto, preserva o que já foi ganho e permite pontuar de novo. Uma rede entre os caminhos impede que a primeira bifurcação interrompa o teste.
- A pista é local, sem alterar o conjunto de pistas compartilhado. O diretor de zonas, a rival e o recorde pessoal ficam fora do experimento. O botão de repetição reinicia atleta, gestos, cronômetro e sequência. A estrutura de diagnóstico vive somente em memória.

## Evidência técnica de 31/12/2026

Windows, Node 22.23.5, Chromium em 390 × 844, qualidade alta e relógio de simulação em passo fixo. O [replay por toque](../../game/scripts/m0b-qa.mjs) usa eventos de toque pelo protocolo do navegador. Um toque aos 19 m é comum às três tentativas. Os tempos abaixo são de jogo. Não medem desempenho do aparelho.

| Rota do replay | Tempo | Grind | Flow confirmado |
| --- | ---: | ---: | ---: |
| Mural, duas claraboias, decolagem, ollie e saída manual | 17,97 s | 19,52 m | 3.395 |
| Mercado, passagem baixa | 19,85 s | 0 m | 206 |
| Mercado, salto, pouso fora da marca e novo ollie | 19,80 s | 0 m | 301 |

No HTML local, os 14 pontos medidos chegaram a 62 chamadas de desenho e 63.062 triângulos. A primeira e a terceira chegadas reportaram 76 geometrias e 15 texturas. Também foram conferidos pausa no grind, retomada e dois reinícios. O [teste de simulação](../../game/src/modes/parkour/m0b-line.test.ts) cobre a passagem, o efeito da velocidade, a rota sem comandos e 1.024 trajetórias geradas com semente 10. A busca inicial encontrou 197 quedas em emendas. O limite lateral e o piso agora usam a mesma posição longitudinal do passo e a repetição fechou as 1.024 tentativas sem queda.

## Decisão pendente

Sinal humano, clipe no celular, desempenho e abertura em Galaxy A54 e iPhone 12 são **N/D**. Aplicar o teste de diferenciação do [roadmap](../../ROADMAP.md) com cinco pessoas novas. Registrar literalmente as duas respostas na ordem prevista, a rota, os gestos voluntários, o primeiro erro, o dispositivo, a qualidade e a repetição espontânea. A decisão depende de ao menos três identificarem o encadeamento e o efeito da passagem sem indução. Se não houver sinal após duas iterações, rever ou cortar a ideia. Este trecho não recebe nota de marco e não abre M1.
