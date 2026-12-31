# Diretrizes para Agentes de IA — FLOWSTATE

Infinite runner mobile (parkour/skate/surf/snowboard), cartoon estilo Hi-Fi Rush. Repo é a fonte única: decisão fora daqui não aconteceu.

## Regras inegociáveis
- **Mobile first (iOS/Android).** Nunca sugira shader de desktop, raytracing ou biblioteca só-web como estrutural. Aparelho de referência: Galaxy A54 / iPhone 12.
- **Performance é contrato:** 60 fps estáveis em aparelho médio (p95 frame ≤16,7 ms), draw calls ≤150, app ≤150 MB, abertura ≤5 s — ver `docs/03-architecture/mobile-performance.md`. **Zero alocação por frame** nos caminhos quentes; object pooling para obstáculos, coletáveis e VFX.
- **Visual:** seguir `docs/02-art-and-audio/art-bible.md` (cartoon Hi-Fi Rush: cel shading, contorno, saturação alta; sem fotorrealismo, sem claymation do BROOMMATES).
- **Escopo:** respeitar a fase ativa do `ROADMAP.md`; marcos sequenciais com gate — sem gate aprovado (incluindo Gate M0 fechado), o próximo marco não nasce, e **é proibido construir marco novo sobre base já superada** (ex.: nunca evoluir M1 sobre `WorldRenderer` 3-faixas Nota 2). Uma frente pesada por vez, sem saturar a máquina. O slice de diferenciação M0b no roadmap é experimento isolado da fase M0, após estabilização dos controles/base unificada e autorização explícita do Matheus; não abre, implementa ou aprova M1. Não avançar modalidades completas antes do gate integral.
- **Barra de qualidade calibrada:** seguir obrigatoriamente `docs/04-production/barra-de-qualidade.md` — Hard Caps (`≤3,0` para base greybox/caixas lisas; `≤4,5` para patamar Voo da Arara `6c3e8d6`; **`≤5,0` "Síndrome de Subway Surfers"** se o loop ainda for majoritariamente desviar de obstáculos estáticos em corredor reto com câmera rígida e sem manobras ativas encadeáveis/interação cinética/identidade própria), 4 subnotas independentes limitadas pelo gargalo (`nota final ≤ min(subnotas) + 1,0`) e **CI verde como pré-requisito (0 pontos extras, nunca bônus de nota)**.
- **Diferenciação jogável:** antes de aprovar M0, cumprir o gate humano de diferenciação e de feel definidos no roadmap e na barra de qualidade; não pontuar features ou mudança de cenário como prova de identidade percebida.
- **Gate por métrica:** do M3 em diante, D1/D7/CPI decidem escalar/pivotar/matar — não opinião. Critério de matar/pivotar escrito antes do marco.
- **Monetização justa:** sem pay-to-win; rewarded opt-in; intersticial bloqueado D0–D2 e desativado após qualquer IAP (relatório Gemini 29/12/2026).
- **Assets/licenças:** só CC0/CC-BY comercial, próprio ou IA com proveniência declarada, registrado em `docs/DEPENDENCIES.md`; Git LFS para binários; um dono por asset/sistema.
- **Código:** TypeScript estrito (engine decidida: Three.js + Capacitor, ADR 0001 aceita pelo critério 100% desenvolvido por IA — código puro, sem editor GUI nem cena binária), simulação em passo fixo desacoplado do render, tuning de negócio em config remota, testes (Vitest) desde o dia 1. Naming: `kebab-case.ts`, `PascalCase` tipos, `camelCase` funções; assets com prefixo `env_`/`prop_`/`char_`/`veh_`/`fx_`/`ui_`; branches `feat/`/`fix/`/`docs/`/`spike/`.

## Fluxo obrigatório antes de codar
1. Ler a spec em `docs/01-gdd/` e a arquitetura em `docs/03-architecture/` (incl. ADR 0001 — engine decidida, com critério de escape se o benchmark M0 falhar).
2. Mudança de engine/padrão/dependência → propor ADR em `docs/03-architecture/adr/` (template em `docs/templates/`).
3. Atualizar a documentação afetada **no mesmo PR**. Documento desatualizado é bug; número sem fonte/data é N/D declarado.

## Entrega (PR)
- PR pequeno e focado: o que muda, por quê, como foi provado. **CI verde é pré-requisito (não bônus de nota)**; merge só com a palavra do Matheus.
- **Visual: prints antes/depois** nas mesmas câmeras + close-ups olhados por quem entrega + comparação lado a lado com a arte conceitual; zona/transição pede clip curto no celular.
- **Sistema: número medido** no aparelho de referência (fps p95, draw calls, tris, MB, abertura); nota ≥7 exige FPS p95 real em GPU (nunca extrapolar SwiftShader).
- **Nota honesta, sem inflar (`docs/04-production/barra-de-qualidade.md`):** qualidade só com revisor independente aplicando as 4 subnotas (incluindo identidade FLOWSTATE, dinamicismo de câmera/verticalidade/mundo vivo e vocabulário de manobras ativas encadeáveis), Hard Caps (`≤3,0` greybox, `≤4,5` nível Voo da Arara atual, `≤5,0` "Síndrome de Subway Surfers") e fórmula do gargalo `min(subnotas) + 1,0`; defeito residual declarado; ninguém declara vencedor abaixo da barra.
