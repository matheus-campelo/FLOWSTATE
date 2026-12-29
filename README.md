# FLOWSTATE (nome provisório)

> **Infinite runner mobile** onde a corrida nunca para — e o esporte muda no meio dela: **parkour** pelos telhados, **skate** na ladeira, **surf** na arrebentação, **snowboard** na montanha, numa corrida infinita só, com biomas se alternando sem loading. **A transição é o diferencial.** Visual cartunesco estilo **Hi-Fi Rush** (cel shading, contorno, saturação alta).

**Meta declarada (Matheus, 29/12/2026):** "um banger na App Store e Play Store" — traduzida em metas mensuráveis (D1 ≥38%, D7 ≥12%, CPI Android ≤US$ 0,50) e gates de matar/pivotar por métrica, sem promessa. Ver [mercado-aso.md](docs/04-production/mercado-aso.md).

**Estado: Marco M0 em revisão de gate (29/12/2026).** Protótipo parkour jogável em Three.js + Capacitor pronto para avaliação humana (Gate M0 em aparelho físico Galaxy A54 / iPhone 12) com CI, preview HTTPS via GitHub Pages e build APK debug Android. Engine **decidida: Three.js + Capacitor** (critério do Matheus: melhor resultado 100% desenvolvido por IA; relatório Gemini recomendava Unity — argumentos e critério de escape registrados na ADR): [ADR 0001](docs/03-architecture/adr/0001-engine-selection.md).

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

## Como rodar
Pré-requisitos: Node.js 22+, Capacitor CLI (incluso em `devDependencies`), Android Studio / Xcode para builds nativos.
```bash
npm --prefix game install
npm --prefix game run dev               # Vite (navegador, iterar rápido)
npm --prefix game run test -- --run     # Vitest — suíte unitária
npm --prefix game run test:solvability  # Simulador de solvabilidade (10.000 combinações)
npm --prefix game run build             # Bundle web de produção (dist/)
npm --prefix game run cap:sync:android  # Sincroniza bundle com o projeto Android (Capacitor)
```

## Regras da casa (herdadas do BROOMMATES)
Gate de diversão cedo e humano · um dono por asset/sistema · PR com prints antes/depois · nota honesta sem inflar · sequencial sem saturar a máquina · direção de arte travada antes de modelar · licença registrada de tudo · repo é a fonte única · métrica manda.
