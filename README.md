# FLOWSTATE (nome provisório)

> **Infinite runner mobile** onde a corrida nunca para — e o esporte muda no meio dela: **parkour** pelos telhados, **skate** na ladeira, **surf** na arrebentação, **snowboard** na montanha, numa corrida infinita só, com biomas se alternando sem loading. **A transição é o diferencial.** Visual cartunesco estilo **Hi-Fi Rush** (cel shading, contorno, saturação alta).

**Meta declarada (Matheus, 29/12/2026):** "um banger na App Store e Play Store" — traduzida em metas mensuráveis (D1 ≥38%, D7 ≥12%, CPI Android ≤US$ 0,50) e gates de matar/pivotar por métrica, sem promessa. Ver [mercado-aso.md](docs/04-production/mercado-aso.md).

**Estado: documentação (29/12/2026).** Nenhum código ainda — primeiro trava-se visão, rota e gates; o M0 prova o feel **no celular**. Engine **decidida: Three.js + Capacitor** (critério do Matheus: melhor resultado 100% desenvolvido por IA; relatório Gemini recomendava Unity — argumentos e critério de escape registrados na ADR): [ADR 0001](docs/03-architecture/adr/0001-engine-selection.md).

## Documentos principais
- [Game Overview](docs/01-gdd/00-game-overview.md) — pitch, pilares, metas
- [Core Loop e Controles](docs/01-gdd/01-core-loop-and-controls.md) · [Modalidades](docs/01-gdd/02-modalities-spec.md) · [Biomas](docs/01-gdd/03-world-and-biomes.md) · [Economia/Live-Ops](docs/01-gdd/04-economy-and-liveops.md)
- [Art Bible](docs/02-art-and-audio/art-bible.md) · [Áudio](docs/02-art-and-audio/audio-direction.md) · [Asset Budget](docs/02-art-and-audio/asset-budget.md)
- [Tech Stack](docs/03-architecture/tech-stack.md) · [Arquitetura](docs/03-architecture/system-architecture.md) · [Performance Mobile](docs/03-architecture/mobile-performance.md) · [ADR 0001](docs/03-architecture/adr/0001-engine-selection.md)
- [Roadmap](ROADMAP.md) · [Plano Swarm](docs/04-production/swarm-implementation-plan.md) · [Matriz de Escopo](docs/04-production/scope-matrix.md) · [Telemetria](docs/04-production/telemetry-plan.md) · [Mercado/ASO](docs/04-production/mercado-aso.md) · [Lições do BROOMMATES](docs/04-production/licoes-broommates.md)
- [AGENTS.md](AGENTS.md) — regras para agentes de código

## Estrutura do repositório
```
flowstate/
├── .github/                 # issue templates + PR template
├── docs/
│   ├── 01-gdd/              # overview, core loop/controles, modalidades, biomas, economia
│   ├── 02-art-and-audio/    # art bible Hi-Fi Rush, áudio, asset budget
│   ├── 03-architecture/     # stack, sistemas, performance, adr/
│   ├── 04-production/       # escopo, telemetria, mercado/ASO, lições
│   └── templates/           # ADR, modalidade, feature spec
├── game/                    # projeto da engine (após ADR 0001)
├── raw-assets/              # fontes fora do build (.blend, .psd, áudio)
├── .gitattributes           # Git LFS para binários
├── AGENTS.md
├── README.md
└── ROADMAP.md
```

## Como rodar (quando existir)
Pré-requisitos previstos: Node 20+, Capacitor CLI, Android Studio / Xcode.
```bash
npm install
npm run dev        # Vite (navegador, iterar rápido)
npm run build && npx cap sync
npm test           # Vitest — desde o dia 1
```

## Regras da casa (herdadas do BROOMMATES)
Gate de diversão cedo e humano · um dono por asset/sistema · PR com prints antes/depois · nota honesta sem inflar · sequencial sem saturar a máquina · direção de arte travada antes de modelar · licença registrada de tudo · repo é a fonte única · métrica manda.
