# Voo da Arara · ponto A · 29/12/2026

Base `9ed9c648eeefa7b5beb710349295796e47f24a05` verificada no GitHub. O DNS impediu o fetch, mas HEAD, origin/main e a API retornaram o mesmo SHA. No worktree separado, só entraram no índice fontes e relatórios. M1 permanece em a918893. No Node 24.22 local (Electron), o cache permitiu Vitest 4.0.16, TypeScript 5.9.3, Three r187 e Vite 7.2.6. O Capacitor web veio do pacote publicado da main fd11aaa. Na revalidação, o fetch confirmou a base e o npm ci instalou o lockfile original em Node 22.23.5. O [relatório do candidato](candidato.md) substitui as medições preliminares.

Os dados [antes](base.json) e [depois](A.json) vêm de `M0_REPORT=qa-artifacts/A npx vitest run arara` em game, com 60 passos/s. Cada gesto ocorre no primeiro passo em que d ≥ marca. O log registra tempo, X, altura, velocidade e Flow no evento. No evento land o saldo ainda é o anterior, boost registra o novo. Com 42 no Duelo, X = 4, 1,15, 3,70, −2 e 2,80 a partir de 0, 98, 156, 194 e 235 m. Sempre ↑81. A rota mínima conserva 4 até 194, 0 até 253 e depois 2,8.

| ↑ nas rampas | Base s / Flow | A s / Flow | Margem base → A em ms |
|---|---|---|---|
| assistência | 22,139 / 1350 | 22,646 / 450 | +127 → +126 |
| 178 | 22,393 / 900 | 22,393 / 900 | −127 → +379 |
| 280 | 22,393 / 900 | 22,393 / 900 | −127 → +379 |
| ambas | 22,646 / 450 | 22,139 / 1350 | −380 → +633 |

A rival mudou de 22,265856 para 22,772148 s pela retirada dos dois prêmios assistidos e confirmação do slide apenas na saída. A margem mudou de 126,978 para 126,332 ms no teste antigo. O replay mínimo ainda vence, com 450 em vez de 1350. ↑174/180/282 não recebe extra. ↑276 é cedo a ponto de cair antes do segundo telhado nas duas versões.

Antes, 5 dos 7 testes de arara-replay falhavam. As duas diagonais de 200 ms perdiam o gesto. Agora os quatro gestos preservam 1,846 m e uma ação. Direção vertical medida desde o extremo, zona morta de 16% do limiar de 8,3% da largura (23–48 px), rearme por inversão ou repouso de 105 ms. Buffer 170 ms e coyote 100 ms.

| Contato | Malha e critério na etapa A | Prova em arara-contact, arara-replay e arara-race |
|---|---|---|
| Barreira | Borda −0,40, tampa −0,38, corpo lateral 0,25 m, núcleo 0,12 m para dentro. Frente na tampa. | −0,32 e −0,30 tropeçam. −0,12 livre. Centro letal. |
| Tanque | Diâmetros 5,15 e 5,20 mais aro radial 0,04 m, topo 3,88. Placa virou pintura. Distância mínima do segmento ao cilindro. Núcleo 0,12 m, tangência até 0,25 m. | Frente, diagonal, lado e tangência nos dois sentidos. |
| Altura | Tampa 1,045 m, folga de 8 cm, raspão até 20 cm abaixo. | Varredura de 0,60 a 1,06 m. |
| Mural | Contato [64, min(69,65+0,20v)[, X ≥3,05, pés entre 0,72 e 3 m e velocidade vertical ≤3. | 2,95 recupera e admite correção após 64,2. 3,05 e 3,15 entram. |
| Claraboia | Frente 20,16, alcance 0,60, largura 2,88, altura 0,975 e apoio até 10 cm do piso. | Contorno, pulo antes, cancelamento. |
| Cano e toldo | Alturas 1,21–2,235, postes 0,14 × 0,22, profundidade nominal + 0,05. Corpo 1,74 e agachado 0,96. Postes raspam. Toldo perdoa, cano pune no centro. | Testes de slide, centro, poste e salto. Um contato por objeto e volta. |
| Pisos | Sem expansão lateral. Seleção do piso mais alto atingível até +19 cm, descida contínua até 16 cm. Busca da face no segmento lateral. | Duas direções, ponte e emenda sem redefinir o corpo. |

No commit A, faixa externa de até 2,4 m e núcleo comum de 1,5 m. Largura ativa = 0,12v limitada a esse intervalo. Pouso manual dá 450 e +2,5 m/s por 1,8 s. A assistência só ajusta alcance. Teto 24. Matriz de 12/14/19/24 m/s, dois lados e três fases dentro do passo. 46 verificações passaram, incluindo abertura neutra 1.000/1.000 e 400×25 voltas contínuas (16 variantes). Isso mede existência de trajetória. O primeiro traçado é fixo. QA de produção com Chrome, SwiftShader, 390×844 e Alta, sem erros de console nas duas versões. Dados brutos de imagens e medições em game/qa-artifacts/base e A, excluídos do Git. Use o script novo com --baseline ou --stage-a sobre o dist correspondente.
