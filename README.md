# FLOWSTATE (nome provisório)

> **Infinite runner mobile** onde a corrida nunca para — e o esporte muda no meio dela: **parkour** pelos telhados, **skate** na ladeira, **surf** na arrebentação, **snowboard** na montanha, numa corrida infinita só, com biomas se alternando sem loading. **Hipótese de diferencial: criar uma linha contínua de manobras, com combo, Flow e momentum atravessando esportes e mudando as possibilidades da próxima trajetória.** Visual cartunesco estilo **Hi-Fi Rush** (cel shading, contorno, saturação alta).

**Meta declarada (Matheus, 29/12/2026):** "um banger na App Store e Play Store" — traduzida em metas mensuráveis (D1 ≥38%, D7 ≥12%, CPI Android ≤US$ 0,50) e gates de matar/pivotar por métrica, sem promessa. Ver [mercado-aso.md](docs/04-production/mercado-aso.md).

**[Jogar Voo da Arara no celular](https://matheus-campelo.github.io/FLOWSTATE/)** · [Testar a linha curta de parkour e skate](https://matheus-campelo.github.io/FLOWSTATE/?m0b=1)

Arraste para escolher o caminho, toque junto à claraboia e deslize para cima ou para baixo para saltar ou deslizar. No computador, use A/D, F e as setas. A [linha curta](docs/04-production/m0b.md) é um experimento isolado. A [ficha de teste](docs/04-production/testes-em-aparelho.md) descreve a medição opcional.

## Retomar o trabalho

Abra a raiz indicada por `git rev-parse --show-toplevel`. O jogo fica em `game/`. Use `git status -sb` para confirmar a branch e consulte o [guia de continuidade](HANDOFF.md#6-estado-do-git) antes de trocar de versão. Use branches na mesma pasta e mantenha backups e outros clones fora dela.

A `main` reúne o roteiro v0.5 e a integração experimental das quatro modalidades. O [guia de continuidade](HANDOFF.md) indica a primeira tarefa do M0 e como verificar o jogo.

## M0 jogável · Voo da Arara

O protótipo abre nos telhados do Rio. Em **Duelo**, tente passar a rival local antes do arco de 360 m. Em **Livre**, faça a mesma rota sem oponente. A corrida continua nos dois modos, mesmo em segundo lugar.

[Ver a corrida com a iluminação anterior](docs/04-production/referencias/voo-da-arara.mp4) · [Comparar as versões e consultar os testes](docs/04-production/m0-voo-da-arara.md) · [Decisões de implementação](docs/03-architecture/adr/0002-parkour-rotas-e-disputa.md)

| No celular | No teclado | Ação |
| --- | --- | --- |
| Arrastar na horizontal | ← → ou A D | Escolher a trajetória e corrigir no ar |
| Puxar para cima, inclusive durante o arraste | ↑, W ou espaço | Saltar ou se lançar do mural |
| Puxar para baixo | ↓ ou S | Deslizar ou descer no ar |
| Tocar em pausa | P ou Esc | Pausar, continuar ou pedir revanche |

**Configurações → Qualidade** oferece Automática, Ultra, Alta, Média, Baixa e Mínima. O [renderizador compartilhado](docs/03-architecture/adr/0003-iluminacao-pbr.md) combina materiais físicos, luz de ambiente e sombras móveis com o contorno dos atletas.

Na primeira bifurcação, vá à esquerda e deslize sob o toldo, ou siga as setas da direita e pule da parede quando aparecer o bico da arara. **Revanche** mantém a semente.

O skate, o surf e o snowboard já existem na integração experimental. A fase ativa é o M0. O [roadmap](ROADMAP.md) prioriza os controles em aparelho real e condiciona o experimento M0b à autorização do Matheus.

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
├── game/                    # TypeScript, Three.js, Capacitor e testes
├── raw-assets/              # fontes fora do build (.blend, .psd, áudio)
├── .gitattributes           # Git LFS para binários
├── AGENTS.md
├── HANDOFF.md               # estado da integração e como retomar
├── changelog.md             # histórico de mudanças e verificações
├── README.md
└── ROADMAP.md
```

## Como rodar
Use Git LFS e Node.js 22+ com npm. No Windows, veja a [configuração local](HANDOFF.md#8-ambiente-local). O Capacitor CLI acompanha as dependências de desenvolvimento. Builds nativos exigem Android Studio ou Xcode.

Na raiz, prepare uma cópia nova com `git lfs pull` e `npm --prefix game ci`. Em uma cópia já preparada, inicie direto pelo comando `dev`. Repita o `ci` quando o lockfile mudar.
```bash
npm --prefix game run dev               # Vite (navegador, iterar rápido)
npm --prefix game run typecheck
npm --prefix game run lint
npm --prefix game run test -- --run     # Vitest — suíte unitária
npm --prefix game run test:solvability  # Simulador de solvabilidade (10.000 combinações)
npm --prefix game run build             # Bundle web de produção (dist/)
npm --prefix game run budget            # Verifica o dist/ recém-gerado
npm --prefix game run build:standalone  # HTML autocontido em game/qa-artifacts/
npm --prefix game run cap:sync:android  # Sincroniza bundle com o projeto Android (Capacitor)
```

## Regras da casa (herdadas do BROOMMATES)
Gate de diversão cedo e humano · um dono por asset/sistema · PR com prints antes/depois · nota honesta sem inflar · sequencial sem saturar a máquina · direção de arte travada antes de modelar · licença registrada de tudo · repo é a fonte única · métrica manda.
