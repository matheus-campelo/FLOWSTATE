# Contratos — FLOWSTATE

Versão 0.2 — 29/12/2026 (pivot mobile). Padrões desde o primeiro commit. Mudança de contrato é decisão registrada aqui, não hábito novo silencioso.

## 1. Código

- TypeScript estrito, sem `any` sem justificativa em comentário.
- Um dono por sistema (estrutura em `ARQUITETURA.md`); comunicação por eventos/contratos tipados.
- Simulação em passo fixo desacoplado do render; nada de gameplay em callback de render.
- **Zero alocação por frame** nos caminhos quentes (movimento, chunks, colisão) — pooling obrigatório; GC hitch quebra feel e retenção.
- Feature nova declara no PR o que degrada nos presets baixo/médio.
- Tuning de negócio (dificuldade, anúncio, recompensa, preço de teste) vive em **config remota**, nunca hardcoded sem caminho de mudança sem update.

## 2. Performance e tamanho (contrato medido)

- Orçamentos de `ARQUITETURA.md` valem como teste: cena-régua no aparelho de referência falha o PR se estourar fps p95, draw calls, tris ou tempo de abertura.
- Tamanho inicial do app ≤ 150 MB vigiado a cada build; asset novo declara custo em MB.
- Teste em **aparelho médio real** é pré-condição de merge de sistema de gameplay — emulador e desktop não provam feel.

## 3. Assets e licenças

- Só **CC0/CC-BY comercial**, próprio ou IA modificada com proveniência declarada.
- Todo asset externo em `docs/DEPENDENCIES.md`: nome, origem, autor, licença, modificação, custo em MB.
- GLB (meshopt), KTX2, escala em metros, pivô padronizado, LOD/pooling quando aplicável.
- Asset cru não entra: retopo, material conferido, print de aprovação na cena-régua da zona.
- Um dono por asset; quem altera, atualiza o registro.

## 4. Naming

- Código: `kebab-case.ts`; classes/tipos `PascalCase`; funções/variáveis `camelCase`.
- Assets: prefixo por tipo — `env_`, `prop_`, `char_`, `veh_` (prancha/skate), `fx_`, `ui_`.
- Branches: `feat/`, `fix/`, `docs/`, `spike/` + slug. Spike não mergeia sem virar decisão registrada.

## 5. Pull requests

- PR pequeno e focado: o que muda, por quê, como foi provado.
- **Entrega visual: prints antes/depois** nas mesmas câmeras + close-ups; quando for zona/transição, clip curto no celular.
- Entrega de sistema: número medido (fps p95, draw calls, tris, MB, tempo de abertura) no aparelho de referência.
- Nota de qualidade só com revisor independente; defeito residual declarado.
- Merge só com palavra do Matheus enquanto o projeto for dele solo; CI verde é pré-condição.

## 6. Testes, analytics e A/B

- Vitest desde o dia 1: matemática de movimento/gerador de pista; simulação determinística para regressão de feel (trajetórias gravadas); padrões de obstáculo validados como vencíveis por teste.
- Evento de analytics novo nasce com nome, propriedades e pergunta que responde registrados — sem evento órfão.
- A/B só com métrica primária, amostra mínima e critério de decisão declarados **antes** de rodar.
- Privacidade: coletar o mínimo, consentimento/ATT e políticas das lojas desde o desenho; nada de dado pessoal sem necessidade declarada.

## 7. Monetização justa

- Sem pay-to-win: IAP é cosmético/conveniência; revive limitado por corrida.
- Rewarded é opt-in; interstitial nunca na primeira sessão e com frequência teto em config remota.
- Mudança de monetização que possa afetar retenção entra como A/B, não como fé.

## 8. Documentação

- Decisão registrada no doc correspondente no mesmo PR que a implementa.
- GDD = design; este arquivo = padrão; `DEPENDENCIES.md` = licença; `MERCADO_ASO.md` = benchmarks com fonte/data.
- Documento desatualizado é bug. Número sem fonte/data é N/D declarado.
