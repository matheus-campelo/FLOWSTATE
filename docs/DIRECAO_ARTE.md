# Direção de Arte — FLOWSTATE

Versão 0.1 — 29/12/2026. Ambição declarada pelo Matheus: **gráficos realistas nível AAA**. Este documento separa o que isso significa de verdade no navegador do que é marketing — porque no BROOMMATES a gente aprendeu que direção travada antes de produzir é o que separa 5,5/10 de jogo de verdade.

## 1. O teto real do realismo em Three.js (honestidade)

**O que AAA nativo tem e a web não entrega igual:**
- Equipes de arte de centenas de pessoas, fotogrametria proprietária em escala, engines com décadas de otimização (Decima, Snowdrop), acesso total à GPU e ao disco.
- Ray tracing completo, volumetria densa, mundos de dezenas de km² com detalhe de perto em tudo.

**O que a web entrega de verdade, com técnica:**
- PBR de qualidade, HDRI, sombras em cascata, pós-processamento moderno (ACES, GTAO, TAA, bloom) — um still bem composto pode parecer "AAA" em screenshot.
- Fotogrametria CC0 de alta qualidade (Poly Haven e similares) para props, rochas, vegetação e HDRI.
- WebGPU compute para água, neve, partículas e nuvens em escala que WebGL2 não alcança.
- Direção de arte forte compensando força bruta: hora dourada, neblina atmosférica, paleta controlada e composição fazem mais pelo "realismo percebido" que triângulo a mais.

**Tradução honesta da meta:** não é "igual ao Riders Republic". É **o jogo web mais bonito que conseguirmos provar em print e em movimento a 60 fps**, com realismo como linguagem (materiais, luz, atmosfera) e legibilidade de gameplay acima de fotorrealismo. Quem prometer mais que isso está vendendo fumaça — e nota inflada a gente não faz mais.

## 2. Referências (e o que pegar de cada uma)

| Referência | Pegar | Não pegar |
|---|---|---|
| **Riders Republic** | Mundo multi-esporte contínuo, energia, leitura de linha | Escala e orçamento de produção |
| **Steep** | Montanha, neve, sensação de altitude e vento | UI e estrutura de eventos |
| **Mirror's Edge** | Legibilidade de parkour: caminho lê pela cor/luz | Estética limpa demais para o nosso mundo vivo |
| **Descenders** | Flow, velocidade, câmera que vende o movimento | Visual procedural simples |
| **Session** | Peso do skate, som e contato com o chão | Simulação hardcore de dois analógicos |

Contraste consciente: o BROOMMATES é claymation tátil saturado; o FLOWSTATE é o oposto — realista, atmosférico, luz natural. Não misturar as linguagens.

## 3. Linguagem visual

- **Luz natural como protagonista:** sol baixo e quente por padrão, céu com nuvens reais, neblina de distância que cria profundidade (e esconde LOD — técnica clássica e honesta).
- **Paleta por zona:** montanha fria e azulada; cidade quente de concreto, vidro e grafite; costa turquesa e areia clara. A transição de paleta ensina o jogador onde ele está sem mapa.
- **Saturação alta onde importa** (correção permanente do Matheus): cor de identidade e elementos jogáveis saturados e legíveis; realismo não é sinônimo de cinza lavado. Linha jogável, perigo e objetivo leem em velocidade.
- **Materiais com história:** concreto manchado, metal oxidado, madeira gasta pelo sal, neve suja perto da vila. Mundo vivido, não showroom.
- **Clima e dia/noite como direção de arte viva:** chuva na cidade (reflexo no asfalto), pôr do sol no surf, nevasca na montanha. Cada condição é um "look" aprovado em print antes de virar sistema.

## 4. Assets: fotogrametria e CC0

- Fontes primárias: **Poly Haven** (CC0: HDRI, texturas, modelos), **ambientCG** (CC0: PBR), modelos CC0/CC-BY registrados um a um.
- Fotogrametria própria futura (celular + processamento) para props de identidade local, se o projeto provar tração.
- Regra herdada: **licença registrada antes de entrar no repo** (`docs/DEPENDENCIES.md`), só CC0/CC-BY comercial ou arte própria/IA modificada com proveniência declarada. Nada de asset "achei no Google".
- Asset cru nunca entra direto: retopo/LOD, textura KTX2, escala e pivô padronizados, print de aprovação no Golden Corner do projeto (cena-régua de luz/material).

## 5. Iluminação e clima dinâmico

Um único estado de mundo (hora, sol, nuvens, vento, maré, swell, neve) alimenta céu, luz, mar, neve e gameplay. Looks aprovados por condição: manhã clara, hora dourada, nublado, chuva, nevasca, noite com iluminação urbana. Cada look é um preset com print de referência; sistema novo não quebra look aprovado sem revisão.

## 6. QA visual (como não repetir o erro do mago fofo)

1. **Referência aprovada antes de produzir** — imagem-alvo por zona/modo, aprovada pelo Matheus.
2. **Print antes/depois em toda entrega visual**, mesmas câmeras, olhado por quem entrega.
3. **Close-up de junção** — onde peças se encontram é onde o olho pega o defeito (olho desencaixado, parte descolada: nunca mais).
4. **Revisor independente** com nota honesta vs. referência; abaixo da barra se declara, não se maquia.
5. **Teste em movimento e em velocidade** — still bonito que quebra a 60 km/h não serve; legibilidade em thumbnail e em descida é critério.
