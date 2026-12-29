# ADR 0003 — Luz de ambiente e materiais físicos no M0

**Implementado no M0 em 29/12/2026. Aprovação em aparelho pendente.**

## Contexto

O duelo e a pista clássica usavam shaders diferentes. A iluminação fixa dos vértices impedia que o atleta e o cenário refletissem o mesmo ambiente. A solicitação de PBR mantém o desenho gráfico dos personagens e a meta de 60 fps.

## Opções consideradas

1. Manter os shaders de cor chapada exigiria implementar separadamente o suporte a sombras, IBL e mapas em cada versão.
2. Usar materiais padrão e um único caminho de iluminação Three.js atende aos dois mundos e permite reduzir o custo por preset.

## Decisão

Implementar a segunda opção. Usar uma sonda RGBE local pré-filtrada uma vez por cena, uma luz direcional com sombra, preenchimento hemisférico, materiais físicos e pós-processamento nativo escalável. Preservar contornos e cores de identificação. A aprovação para lançamento exige p95 de até 16,7 ms em hardware de referência.

## Configuração verificada

- [Sonda própria](../../../game/scripts/bake-sky.mjs) em RGBE de 512 × 256. Para regenerar, executar `node scripts/bake-sky.mjs` em `game/`. A cena usa o resultado PMREM com intensidade 0,54. A câmera vê a ilustração da baía ou o céu do modo clássico. Os dois refletem a mesma sonda. Essa etapa dispensa captura adicional por quadro.
- No Three.js r188 o carregador de RGBE vigente é [HDRLoader](../../../game/src/render/race-pipeline.ts). `RGBELoader` é um alias obsoleto. A biblioteca converte `PCFSoftShadowMap` em `PCFShadowMap`. O pipeline usa PCF diretamente com raio 1,55, janela de 28 × 34 metros e centro alinhado aos texels. O deslocamento de profundidade é −0,00024 e o deslocamento na normal varia de 0,025 a 0,042.
- O passe de brilho seleciona luminância linear a partir de 1,12, filtra em meia resolução e combina três níveis de mipmap na saída. ACES com exposição 0,98 e a conversão final para sRGB acontecem uma vez. A câmera mantém a variação de campo de visão original.
- A cidade usa índices ordenados por nível de detalhe. O passe de sombra usa as silhuetas e omite a decoração. A pista clássica, os decalques de contato dos obstáculos e as partículas usam instâncias. As malhas nascem em código. Não há arquivos de geometria a comprimir com Draco. Os mapas ilustrados usam WebP e a sonda mantém a faixa dinâmica em RGBE.
- O descarte libera alvos de composição, PMREM, sombras, texturas, instâncias, geometrias e materiais. Ver [orçamentos por qualidade](../mobile-performance.md) e [comparação visual](../../04-production/m0-voo-da-arara.md).

## Consequências

A etapa HDR aumenta o uso de memória e o custo por pixel. Os presets econômicos dispensam a composição HDR, conservam o mapeamento de tons e reduzem a resolução da sombra. Simulação, entradas e colisões permanecem independentes do renderizador.
