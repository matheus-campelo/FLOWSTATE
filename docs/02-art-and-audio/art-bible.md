# Art Bible — FLOWSTATE (cartoon estilo Hi-Fi Rush)

Versão 0.4 — 29/12/2026. **Correção do Matheus: "visualmente tem que ser cartunesco igual hifi"** — referência-mestra **Hi-Fi Rush**. Realismo fora do escopo: cartoon roda mais leve, lê melhor em tela pequena/velocidade/clip de 15 s e vira identidade no ícone da loja.

## 1. A linguagem: cartoon com energia rítmica
- **Luz e materiais no M0.** O [ADR 0003](../03-architecture/adr/0003-iluminacao-pbr.md) atualiza a direção técnica. Manter as grandes áreas de cor e a sombra colorida do desenho. Usar luz de ambiente e resposta física para separar tecido, esmalte, metal, vidro e concreto. Reservar o brilho para os fones, a mochila e reflexos fortes. Conferir as [mesmas câmeras antes e depois](../04-production/m0-voo-da-arara.md).
- **Contornos:** outline escuro expressivo em personagem, obstáculos e props de perto (inverted hull; custo em [mobile-performance.md](../03-architecture/mobile-performance.md)); legível em tela pequena sem virar sujeira em velocidade.
- **Cores saturadas chapadas:** paleta gráfica, contraste alto, cor de identidade por zona. Saturação alta é regra permanente do Matheus — aqui é a linguagem inteira. Plano jogável saturado e nítido; fundo em valores mais suaves/névoa colorida.
- **Formas exageradas:** proporções chunky, silhuetas grandes, props com "personagem" (prancha/skate/obstáculo com forma própria, não caixa genérica).
- **Energia rítmica:** squash & stretch, linhas de ação, onomatopeia gráfica discreta em manobra/transição (WHOOSH!, SNAP!), partículas gráficas (estrelas, faíscas chapadas), câmera com punch em transição. Ritmo como camada de feel, sem virar jogo de ritmo obrigatório.
- **UI como quadrinhos:** tipografia bold, selos de manobra, HUD mínimo e gráfico — tela de resultado é pôster, não planilha.

Apoio: *Jet Set Radio* (atitude/cor urbana), *Alto's Odyssey* (paleta que muda), *Subway Surfers* (leitura instantânea), *Descenders* (câmera que vende velocidade). Contraste com o BROOMMATES: lá claymation tátil; aqui cartoon gráfico chapado — saturação é o ponto comum, linguagem não se mistura.

**Risco nomeado:** cartoon mal executado vira "jogo genérico de anúncio". A barra é Hi-Fi Rush: contorno limpo, paleta disciplinada, squash & stretch de verdade — não filtro toon sobre modelo qualquer.

## 2. Identidade por zona (a troca de paleta é o aviso de transição)
| Zona | Paleta/luz | Assinatura |
|---|---|---|
| Parkour (urbano) | Céu ciano chapado, blocos de cor, grafite; laranja vibrante + concreto claro | Telhados legíveis, perigo em vermelho/laranja saturado |
| Skate (orla/ladeira) | Pôr do sol rosa/laranja em bandas, amarelo sol, magenta, turquesa | Corrimão destacado, sombra longa roxa, palmeiras silhueta |
| Surf (costa) | Turquesa/azul elétrico chapado, espuma branca gráfica, coral | Parede da onda como forma gráfica, spray em gotas cartoon |
| Snowboard (alpino) | Branco azulado, céu índigo, violeta nas sombras, vermelho neon em sinalização | Spray de powder em nuvens gráficas, bandeiras saturadas, pinheiros verde-escuro chapado |

Cada zona tem look aprovado em print (cena-régua) antes de produzir asset em massa.

## 3. Personagem e cosméticos
Silhueta grande e expressiva, visto de costas/3-4: roupa, cabelo e equipamento são identidade e produto cosmético — ler em movimento e em thumbnail. Animação com antecipação/overshoot + procedural leve (inclinação no carving, braços de equilíbrio). Queda é comédia gráfica: estrelas girando, pose exagerada, sem ragdoll caro.

## 4. Assets e licenças
Estilizado próprio é o caminho principal. CC0/CC-BY só como base retrabalhada para a linguagem, registrado em `docs/DEPENDENCIES.md` (criar no primeiro asset externo). GLB leve (meshopt), textura chapada pequena ou cor por vértice/material, LOD/pooling. Asset cru não entra: forma, contorno e paleta conferidos na cena-régua. Orçamentos em [asset-budget.md](asset-budget.md).

## 5. QA visual
1. Referência aprovada pelo Matheus por zona antes de produzir.
2. Prints antes/depois nas mesmas câmeras + close-ups, olhados por quem entrega.
3. Revisor independente, nota honesta vs. referência; "cartoon genérico" é reprovação declarada.
4. Teste no celular, em velocidade e em thumbnail (48px).
5. Teste do clip: 15 s com transição vendem sem narração — se não vende, direção ou câmera estão erradas.

## Técnica Hi-Fi Rush viável em mobile — relatório Gemini 29/12/2026

- **Referência histórica do relatório, anterior ao ADR 0003.** O visual de console (deferred multi-G-buffer, shadow color volumes) **não** transfere para GPU mobile TBDR; a assinatura vem de: cel-shading em 2 bandas com cor de sombra por bioma (índigo urbano, turquesa costeiro, azul-gelo alpino — nunca preto puro), contorno inverted hull só em jogador/equipamento/obstáculo crítico (normais suavizadas pré-calculadas, espessura por vertex color, fade por distância) + linhas pintadas no cenário distante, halftone/hatching procedurais inline no shader (sem pós fullscreen), luz do protagonista desacoplada do cenário + rim complementar, sombra blob/decal sob o jogador (leitura de altura do salto), VFX em flipbook alpha-clip (menos overdraw) e onomatopeias em pool com squash-and-stretch.
- **Animação stepped do personagem a ~15 fps** sobre física/câmera a 60 fps é assinatura do estilo e economiza CPU — testar no M0/M1, não assumir.
- Leitura de obstáculo nunca só por cor: geometria/listras/setas por tipo (acessibilidade).
