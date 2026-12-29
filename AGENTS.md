# Diretrizes para Agentes de IA — FLOWSTATE

Infinite runner mobile (parkour/skate/surf/snowboard), cartoon estilo Hi-Fi Rush. Repo é a fonte única: decisão fora daqui não aconteceu.

## Regras inegociáveis
- **Mobile first (iOS/Android).** Nunca sugira shader de desktop, raytracing ou biblioteca só-web como estrutural. Aparelho de referência: Galaxy A54 / iPhone 12.
- **Performance é contrato:** 60 fps estáveis em aparelho médio (p95 frame ≤16,7 ms), draw calls ≤150, app ≤150 MB, abertura ≤5 s — ver `docs/03-architecture/mobile-performance.md`. **Zero alocação por frame** nos caminhos quentes; object pooling para obstáculos, coletáveis e VFX.
- **Visual:** seguir `docs/02-art-and-audio/art-bible.md` (cartoon Hi-Fi Rush: cel shading, contorno, saturação alta; sem fotorrealismo, sem claymation do BROOMMATES).
- **Escopo:** respeitar a fase ativa do `ROADMAP.md`; marcos sequenciais com gate — sem gate aprovado, o próximo não nasce. Uma frente pesada por vez, sem saturar a máquina.
- **Gate por métrica:** do M3 em diante, D1/D7/CPI decidem escalar/pivotar/matar — não opinião. Critério de matar/pivotar escrito antes do marco.
- **Monetização justa:** sem pay-to-win; rewarded opt-in; intersticial bloqueado D0–D2 e desativado após qualquer IAP (relatório Gemini 29/12/2026).
- **Assets/licenças:** só CC0/CC-BY comercial, próprio ou IA com proveniência declarada, registrado em `docs/DEPENDENCIES.md`; Git LFS para binários; um dono por asset/sistema.
- **Código:** TypeScript estrito (engine decidida: Three.js + Capacitor, ADR 0001 aceita pelo critério 100% desenvolvido por IA — código puro, sem editor GUI nem cena binária), simulação em passo fixo desacoplado do render, tuning de negócio em config remota, testes (Vitest) desde o dia 1. Naming: `kebab-case.ts`, `PascalCase` tipos, `camelCase` funções; assets com prefixo `env_`/`prop_`/`char_`/`veh_`/`fx_`/`ui_`; branches `feat/`/`fix/`/`docs/`/`spike/`.

## Fluxo obrigatório antes de codar
1. Ler a spec em `docs/01-gdd/` e a arquitetura em `docs/03-architecture/` (incl. ADR 0001 — engine decidida, com critério de escape se o benchmark M0 falhar).
2. Mudança de engine/padrão/dependência → propor ADR em `docs/03-architecture/adr/` (template em `docs/templates/`).
3. Atualizar a documentação afetada **no mesmo PR**. Documento desatualizado é bug; número sem fonte/data é N/D declarado.

## Entrega (PR)
- PR pequeno e focado: o que muda, por quê, como foi provado. CI verde é pré-condição; merge só com a palavra do Matheus.
- **Visual: prints antes/depois** nas mesmas câmeras + close-ups olhados por quem entrega; zona/transição pede clip curto no celular.
- **Sistema: número medido** no aparelho de referência (fps p95, draw calls, tris, MB, abertura).
- **Nota honesta, sem inflar:** qualidade só com revisor independente; defeito residual declarado; ninguém declara vencedor abaixo da barra.
