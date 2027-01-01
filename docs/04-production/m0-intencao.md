# M0 · Intenção dos gestos

Em 31/12/2026, a [issue #4](https://github.com/matheus-campelo/FLOWSTATE/issues/4) descrevia saltos e deslizes involuntários ao dirigir na versão `c4cfa9c`. O problema também foi reproduzido na integração `96c17e6`. Matheus informou que não tinha aparelho, navegador ou gravação do relato para fornecer. Os trajetos a seguir são sintéticos. A frequência nesta bateria de casos adversos não estima a frequência de erro de uma pessoa.

## Antes e depois

Fonte local de 31/12/2026, Windows, Node 22.23.5, Vitest 4.1.12. Rodar `npm --prefix game test -- --run src/core/arara-input.test.ts`. [Trajetos completos](../../game/src/core/arara-input.test.ts), em pixels CSS relativos a 390 px. Para comparar, aplicar o mesmo arquivo à base `96c17e6`. Cada uma das dez curvas combina larguras de 320, 360, 390, 430 e 768 px, durações de 80 e 200 ms e os dois sentidos de X e Y.

| Intenção | Pontos de referência (ΔX, ΔY) | Divergências antes | Depois |
|---|---|---:|---:|
| Arco lateral | (38,9) → (77,25) → (118,43) → (158,56) → (182,61) | 32/40 | 0/40 |
| Diagonal rasa | (165,74) | 40/40 | 0/40 |
| S lateral | (148,54) → (112,46) → (56,14) → (4,−7) | 40/40 | 0/40 |
| Inversão de X | (144,39) → (76,58) → (12,72) → (−46,65) | 40/40 | 0/40 |
| Oscilação lateral | até (184,32), volta a (55,8) | 0/40 | 0/40 |
| Vertical, diagonal, evento único ou puxada ao fim da curva | (0,61), (85,60), (100,61) ou (147,109) | 0/160 | 0/160 |
| Puxada oposta à deriva | (90,−28) → (135,−52) → (130,−20) → (124,14) | 40/40 | 0/40 |

O reconhecimento antigo permitia que um flick horizontal reiniciasse a referência de X usada para filtrar Y. O limite vertical saturava em 64 px mesmo após muito deslocamento lateral. Na inversão, o avanço lateral líquido podia cair a zero.

[AraraInput](../../game/src/core/arara-input.ts) compara a subida e a descida separadamente com o percurso em X. Cada pixel lateral fora da folga de 2 px custa 0,55 px de intenção vertical. A ação pede deslocamento vertical de 10,5% da largura (34–52 px) e saldo de pelo menos 10% desse limite. Uma puxada contrária completa rearma no mesmo toque. Para repetir na mesma direção é preciso uma pausa ou um trecho lateral de 120 ms. Um toque sustentado não sobrescreve o gesto ao soltar. A perda da captura do ponteiro cancela o comando pendente.

A resposta em X tem zona morta de 1% e ganho progressivo até 17,5% da largura. Em 390 px, arrastar 3 px agora move 0 m e 20 px movem cerca de 0,38 m (antes 0,09 e 0,62 m). Um quarto da tela continua pedindo 3 m. Ao atingir o limite da pista, a primeira correção contrária é aproveitada. São parâmetros candidatos a validar no polegar.

## Integração e limites

Os replays de física usam o motor a 60 Hz em cada largura, com mercado, mural, saída na ponte, duas rampas manuais e arco de 360 m. A sequência de toque do Chromium em retrato também percorre essas rotas. O registro de 31/12 está no [changelog](../../changelog.md).

Ainda faltam amostras de toque e avaliação humana no Galaxy A54 e no iPhone 12. Registrar modelo, SO, build, preset, largura útil, gesto desejado, amostras X/Y/tempo, ação recebida e relato literal. Repetir em curva, zigue-zague, diagonal, inversão, pausa e cancelamento, incluindo 80 e 200 ms. A aprovação de M0 exige também os dois playtests e o orçamento físico do [roadmap](../../ROADMAP.md).

## Gestos que começam no aviso de manobra · 31/12/2026

Outro problema apareceu nos testes do HUD. O botão do aviso ficava por cima da pista e dependia de um clique sintetizado pelo navegador. Um arraste iniciado no aviso não era lido pelo reconhecedor de movimento. Na bateria de Chromium em Windows, o salto e a correção lateral falharam em todas as oito dimensões de tela. Um toque curto no aviso de deslize também não foi confirmado na sequência automatizada.

O aviso agora encaminha o mesmo ponteiro ao controle da pista. O atalho contextual só vale para toque curto, dentro do limite de movimento e enquanto o mesmo aviso segue ativo. Arrastar para o lado preserva a oportunidade de saltar no passo seguinte. Teclado e tecnologia assistiva mantêm a ativação do botão.

`node game/scripts/visual-qa.mjs --native-gl --layouts` repetiu os três gestos em oito tamanhos, incluindo 320 × 568 e 568 × 320. Os 24 casos passaram. A captura 16 do roteiro padrão usa o próprio aviso no mural, com verificação da sequência antes e depois do salto. Estes casos complementam a reprodução controlada e continuam sem um registro do incidente original no dispositivo.

### Captura local opcional · 31/12/2026

O [protocolo em aparelho](testes-em-aparelho.md) permite capturar um trecho real com `?medir=gestos` e reproduzir a interpretação de cada amostra. O ganho foi ensaiado em Chromium com `node game/scripts/visual-qa.mjs --native-gl --report` e novamente com `--m0b`. O teste exporta o JSON pelo próprio botão do jogo e verifica também o caminho sem permissão de cópia. As amostras produzidas pelo navegador em teste continuam sendo sintéticas. O gesto original relatado na issue ainda está indisponível.
