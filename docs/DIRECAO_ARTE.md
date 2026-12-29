# Direção de Arte — FLOWSTATE

Versão 0.3 — 29/12/2026. **Correção do Matheus (29/12/2026): "visualmente tem que ser cartunesco igual hifi"** — referência **Hi-Fi Rush**. Isso **substitui** o realista premium das versões anteriores: realismo sai do escopo. Cartoon estilizado, além de identidade, é vantagem técnica no celular: roda mais leve, lê melhor em tela pequena, em velocidade e em clip de 15s.

## 1. A linguagem: cartoon com energia rítmica

- **Cel shading / toon:** luz em bandas chapadas (2–3 degraus), sombra colorida (nunca preto puro — sombra azul/roxa conforme a zona), sem gradiente fotográfico.
- **Contornos:** outline escuro e expressivo em personagem, obstáculos e props de perto (inverted hull ou pós-processamento — custo avaliado em `ARQUITETURA.md`); espessura legível em tela pequena sem virar sujeira em velocidade.
- **Cores saturadas chapadas:** paleta gráfica, contraste alto, cor de identidade por zona. Saturação alta sempre foi regra do Matheus — aqui ela é a linguagem inteira.
- **Formas exageradas:** proporções chunky, silhuetas grandes e legíveis, props com "personagem" (prancha, skate e obstáculos com forma própria, não caixa genérica).
- **Energia rítmica:** o mundo pulsa com o flow — squash & stretch no personagem, impacto com linhas de ação e onomatopeia gráfica discreta (manobra/transição), partículas gráficas (estrelas, faíscas chapadas), câmera com punch em transição. Música/ritmo como camada de feel (sem virar jogo de ritmo obrigatório).
- **UI como quadrinhos:** tipografia bold, balões e selos de manobra, HUD mínimo e gráfico — a tela de resultado é um pôster, não uma planilha.

Referência-mestra: **Hi-Fi Rush** (cel shading, contorno, cor, ritmo). Apoio: *Jet Set Radio* (atitude e cor urbana), *Alto's Odyssey* (paleta que muda e emociona), *Subway Surfers* (leitura instantânea), *Descenders* (câmera que vende velocidade). Contraste com o BROOMMATES: lá claymation tátil; aqui cartoon gráfico chapado — saturação é o ponto comum, linguagem não se mistura.

## 2. Por que cartoon ganha no mobile (honestidade técnica)

- **Performance:** toon shader é barato (sem PBR completo, sem textura pesada); sobra orçamento para 60 fps em aparelho médio e app menor — os dois fatores que mais pesam em retenção e CPI.
- **Leitura:** obstáculo, perigo e recompensa leem por silhueta + cor chapada em tela pequena e a 60 km/h; realismo lavado some no celular.
- **Clip/loja:** thumbnail e vídeo de 15s com cor saturada e contorno param o dedo no feed; é o criativo pronto.
- **Produção:** asset estilizado perdoa low-poly e textura simples; iteração de zona/cosmético fica rápida para live ops.
- **Risco nomeado:** cartoon mal executado vira "jogo genérico de anúncio". A barra é Hi-Fi Rush: contorno limpo, paleta disciplinada, animação com squash & stretch de verdade — não filtro toon jogado sobre modelo qualquer.

## 3. Linguagem por zona

| Zona | Paleta/luz | Assinatura visual |
|---|---|---|
| Parkour (cidade) | Céu ciano chapado, prédios em blocos de cor, grafite | Telhados legíveis, perigo em vermelho/laranja saturado |
| Skate (ladeira/orla) | Pôr do sol rosa/laranja em bandas, palmeiras silhueta | Corrimão destacado, sombra longa roxa |
| Surf (arrebentação) | Turquesa chapado, espuma branca gráfica, sol disco | Parede da onda como forma gráfica, spray em gotas cartoon |
| Snowboard (montanha) | Branco azulado, céu índigo, pinheiros verde-escuro chapado | Spray de powder em nuvens gráficas, bandeiras saturadas |

A troca de paleta **é** o aviso de transição. Cada zona tem look aprovado em print (cena-régua) antes de produzir asset em massa.

## 4. Personagem e cosméticos

Silhueta grande e expressiva, visto de costas/3-4: roupa, cabelo e equipamento são identidade e produto cosmético — precisam ler em movimento e em thumbnail. Animação com squash & stretch, antecipação e overshoot (princípios clássicos de cartoon) + procedural leve (inclinação no carving, braços de equilíbrio). Queda é comédia gráfica: estrelas girando, pose exagerada, sem ragdoll caro.

## 5. Assets e licenças

Estilizado próprio é o caminho principal (forma exagerada não se compra em banco fotográfico). CC0/CC-BY só como base retrabalhada para a linguagem, registrado em `docs/DEPENDENCIES.md`. GLB leve (meshopt), textura chapada pequena ou cor por vértice/material, LOD e pooling para o orçamento de `ARQUITETURA.md`. Asset cru não entra: forma, contorno e paleta conferidos na cena-régua da zona.

## 6. QA visual

1. Referência aprovada pelo Matheus por zona antes de produzir (quadro de Hi-Fi Rush + paleta da zona lado a lado).
2. Print antes/depois nas mesmas câmeras + close-up de junção/contorno, olhado por quem entrega.
3. Revisor independente com nota honesta vs. referência; "cartoon genérico" é reprovação declarada.
4. **Teste no celular, em velocidade e em thumbnail:** contorno e cor têm que ler em tela pequena a 60 km/h.
5. **Teste do clip:** 15s com transição vendem sem narração — se não vende, direção ou câmera estão erradas.
