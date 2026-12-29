# Performance Mobile — Orçamento-Contrato

Aparelho de referência: **Galaxy A54** (médio Android) e **iPhone 12**. Medido em cena real (cena-régua da zona mais pesada) a cada marco; estourar o teto falha o PR. "Otimiza depois" não existe — o M0 roda no celular desde o primeiro dia.

| Métrica | Teto |
|---|---|
| FPS | 60 estáveis (p95 frame ≤16,7 ms); preset baixo: 30 estáveis sem quebrar feel |
| Draw calls | ≤150 (contorno incluído) |
| Triângulos visíveis | ≤600 mil |
| Texturas residentes | ≤256 MB (KTX2) |
| RAM em execução | Pico <600 MB |
| Tamanho inicial do app | ≤150 MB (meta 100 MB); assets extras sob demanda |
| Abertura até jogar | ≤5 s no aparelho de referência (cold start <4 s até menu jogável) |
| Estabilidade térmica | 15 min contínuos sem queda severa por throttling |
| Crash-free | ≥99,5% |

Regras: presets baixo/médio/alto desde o M0 (resolução dinâmica, sombras, partículas e pós escalam; jogabilidade e leitura não); zero alocação por frame nos caminhos quentes (pooling); feature nova declara no PR o que degrada nos presets; teste em aparelho médio real é pré-condição de merge de gameplay — emulador/desktop não provam feel. Orçamento por asset: [asset-budget.md](../02-art-and-audio/asset-budget.md).
