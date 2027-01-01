# Performance Mobile — Orçamento-Contrato

Aparelho de referência: **Galaxy A54** (médio Android) e **iPhone 12**. Medido em cena real (cena-régua da zona mais pesada) a cada marco; estourar o teto falha o PR. "Otimiza depois" não existe — o M0 roda no celular desde o primeiro dia.

| Métrica | Teto |
|---|---|
| FPS | 60 estáveis em corrida em todos os níveis (p95 de até 16,7 ms) |
| Draw calls | ≤150 (contorno incluído) |
| Triângulos visíveis | ≤600 mil |
| Texturas residentes | ≤256 MB (KTX2) |
| RAM em execução | Pico <600 MB |
| Tamanho inicial do app | ≤150 MB (meta 100 MB); assets extras sob demanda |
| Abertura até jogar | ≤5 s no aparelho de referência (cold start <4 s até menu jogável) |
| Estabilidade térmica | 15 min contínuos sem queda severa por throttling |
| Crash-free | ≥99,5% |

Regras: presets baixo/médio/alto desde o M0 (resolução dinâmica, sombras, partículas e pós escalam; jogabilidade e leitura não); zero alocação por frame nos caminhos quentes (pooling); feature nova declara no PR o que degrada nos presets; teste em aparelho médio real é pré-condição de merge de gameplay — emulador/desktop não provam feel. Orçamento por asset: [asset-budget.md](../02-art-and-audio/asset-budget.md).

## Configuração do renderizador do M0

Fonte de 29/12/2026 em [race-pipeline.ts](../../game/src/render/race-pipeline.ts) e [quality-presets.ts](../../game/src/render/quality-presets.ts). O limite de pixels vale para o buffer 3D. O HUD conserva a resolução do navegador. A escala incide sobre o DPR limitado a 2. Prevalece o menor valor entre a escala e o limite de área.

| Nível | Escala | Pixels por quadro | Sombra PCF | Composição |
| --- | ---: | ---: | ---: | --- |
| Ultra | 100% | 2.073.600 | 1536² | HDR e brilho |
| Alta | 100% | 1.440.000 | 1024² | HDR e brilho |
| Média | 88% | 960.000 | 768² | Direta |
| Baixa | 80% | 640.000 | 512² | Direta |
| Mínima | 75% | 400.000 | Contato | Direta |

A qualidade automática começa em Alta. No Voo da Arara, os ajustes permitem fixar Alta, Média ou Baixa. O controlador ainda dispõe dos dois extremos. Ao trocar o nível, o monitor descarta os tempos do nível anterior. Em Baixa e Mínima, o bairro simplifica as fachadas antes, aproxima o corte de distância e desliga a torcida.

O caminho HDR usa MSAA 4× ou 2× conforme o suporte a RGBA16F, com SMAA como alternativa. O caminho direto solicita antialiasing do navegador. Sem suporte a alvos de cor flutuantes, o preenchimento hemisférico assume a luz indireta. O contador de chamadas inclui sombra, cena e composição. Os relatórios de [QA do protótipo](../04-production/m0-voo-da-arara.md) distinguem os orçamentos verificados no navegador dos testes térmicos pendentes em aparelho.

## Orçamento térmico e entrega — relatório Gemini 29/12/2026

- **Orçamento sustentado ≤11 ms/frame** (~65% da janela de 16,66 ms) para não entrar em thermal throttling após 8–10 min; teste de 30 min contínuos em Android intermediário real é gate, não opcional.
- **<100k triângulos visíveis**, texturas **ASTC** (4×4 personagem/UI, 6×6 cenário), 512–1024 px, GC <1 KB/frame (meta 0) durante a corrida.
- **Floating origin a cada 1000 m** (jogador avança; deslocamento consumido por chunks, partículas world-space, trails e câmera) — bem antes do jitter de float (~5000 m).
- **Pooling zero-GC com pré-aquecimento fatiado:** carregar prefabs do próximo bioma ~15s antes do portal e popular pool 1–2 objetos/frame (<1 ms/frame); nada de instantiate/destroy em corrida.
- **Entrega modular, base <140 MB** (alerta das lojas em 200 MB): base = engine + core + 2 biomas + FTUE; surf/snowboard e sazonais via Play Asset Delivery / Apple Background Assets ou equivalente da rota escolhida. Gate de CI: alerta >130 MB, bloqueio >160 MB.
- **Adaptive performance em tiers** (Ultra→Minimal): downgrade imediato ao cruzar limiar térmico/frame-time p95, histerese de 30–60s para subir; ajusta render scale (1,0→0,75), distância de contorno, LOD bias, partículas e halftone. Menu/garagem a 30 fps.
- Hardware-alvo do relatório: Android Mali-G57/G68 ou Snapdragon 6xx/7xx, 4 GB RAM; iPhone 12+. (Nosso aparelho de referência segue Galaxy A54/iPhone 12.)

## Ensaio local no M0 · 31/12/2026

Com `?medir=1`, [SessionPerf](../../game/src/core/session-perf.ts) mantém histogramas pré-alocados de intervalos de rAF, quantidade de quadros por preset e picos de chamadas e triângulos. Guarda o total e até 60 blocos de um minuto ativo, incluindo o último incompleto. Em pausa, retomada ou reinício a nova sequência descarta o intervalo que abrangia o menu. O relatório identifica a maior sequência ininterrupta. O controle adaptativo continua usando a janela curta de `PerfMonitor`. O histograma longo não interfere na escolha de qualidade.

A [ficha de medição](../04-production/testes-em-aparelho.md) distingue os indicadores locais de tempo de GPU, RAM residente e apresentação física no telefone. O modo adicional `?medir=gestos` guarda uma janela circular de eventos em memória. Ambos ficam desligados por padrão. O painel e a coleta não pedem serviço remoto. Não há degradação específica por preset. A cópia e a serialização ocorrem no painel fora da corrida.
